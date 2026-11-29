import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { bundleGlbParts } from '../../core/conversion/unity/bundle-glb-parts.mjs'
import { installDefoldHandoff } from '../../core/engines/defold/editor/install.mjs'

const run = promisify(execFile)
const automation = '/api/index/automation'

async function responseJson(response, status) {
  const body = await response.json()
  assert.equal(response.status, status, JSON.stringify(body))
  return body
}

export async function autoImportUnityPrefab(server, root, fixture, unityEditorVersion, { collisionShapes = 5 } = {}) {
  const folder = join(root, 'watched-prefabs')
  const destination = join(root, 'automatic-handoff')
  await Promise.all([mkdir(folder), mkdir(destination)])
  const { library } = await responseJson(await server.post('/api/index/libraries', { path: folder }), 201)
  const scope = automation + '?library=' + library.id
  const saved = await responseJson(await server.post(automation, {
    enabled: true, libraryId: library.id, revision: 0, unityEditorVersion, defoldDestination: destination,
    settings: { formats: ['unitypackage'], exportFormats: unityEditorVersion ? 'fbx,glb' : 'glb', previews: true, duplicates: true },
  }), 200)
  const initial = saved.runs[0].id
  const wait = async select => {
    const until = Date.now() + 120_000
    let value
    do {
      value = await responseJson(await server.request(scope), 200)
      const found = select(value.runs)
      if (found) return found
      await delay(180)
    } while (Date.now() < until)
    assert.fail('Prefab automation did not finish: ' + JSON.stringify(value))
  }
  assert.equal((await wait(runs => runs.find(run => run.id === initial && run.finishedAt))).phase, 'complete')
  const path = join(folder, basename(fixture))
  await rename(fixture, path)
  const finished = await wait(runs => runs.find(run => run.trigger === 'change' && run.finishedAt))
  assert.equal(finished.phase, 'complete', JSON.stringify(finished.report))
  assert.equal(finished.unityEditorVersion ?? '', unityEditorVersion)
  assert.deepEqual(finished.report.defold.issues, [])
  const deliveries = finished.report.defold.projects.flatMap(project => project.exports)
  assert.ok(deliveries.length && deliveries.every(delivery => delivery.compatibility === 'bob-build-pass'))
  assert.equal(deliveries.reduce((count, delivery) => count + (delivery.collisionShapes ?? 0), 0), collisionShapes)
  assert.ok(finished.report.previews.indexed > 0)
  const { jobs } = await responseJson(await server.request(automation + '/' + finished.id + '/jobs'), 200)
  const packages = jobs.filter(job => job.type === 'package-import')
  assert.equal(packages.length, 1)
  assert.equal(packages[0].editorVersion ?? '', unityEditorVersion)
  return { path, deliveries, job: (await responseJson(await server.request('/api/index/jobs/' + packages[0].id), 200)).job }
}

export async function verifyUnityPrefabDefold(t, server, root, job, row, { engineless = false } = {}) {
  const bob = process.env.ASSET_VIEWER_DEFOLD_BOB
  assert.ok(bob, 'Configure the official Bob archive for the prefab runtime check.')
  const model = row.exports.find(file => file.role === 'prefab' && file.format === 'glb')
  assert.equal(model?.status, 'converted', JSON.stringify(row.exports))
  const collision = row.exports.find(file => file.role === 'collision-shapes')
  const shapes = ['box', 'sphere', 'capsule', 'hull', 'mesh']
  assert.equal(collision?.shapes, shapes.length)
  const document = JSON.parse(await readFile(join(job.result.directory, collision.path), 'utf8'))
  assert.equal(document.status, 'partial')
  assert.equal(document.modelSha256, model.sha256)
  assert.deepEqual(document.shapes.map(shape => shape.type), shapes)
  const { document: data, data: binary } = bundleGlbParts(await readFile(join(job.result.directory, model.path)))
  const mesh = data.nodes.find(node => node.name === 'BoxMesh')
  const parent = data.nodes.find(node => node.children?.includes(data.nodes.indexOf(mesh)))
  assert.ok(mesh?.translation && parent?.rotation && parent?.scale, JSON.stringify(data.nodes))
  const basis = new Matrix4().compose(new Vector3().fromArray(parent.translation ?? [0, 0, 0]),
    new Quaternion().fromArray(parent.rotation), new Vector3().fromArray(parent.scale))
  const position = new Vector3().fromArray(mesh.translation).applyMatrix4(basis)
  assert.ok(position.distanceTo(new Vector3(-1.2, 0, 0.85)) < 0.001, JSON.stringify(data.nodes))
  const post = async (path, value, status = 200) => {
    const response = await server.post(path, value)
    const data = await response.json()
    assert.equal(response.status, status, JSON.stringify(data))
    return data
  }
  const destination = join(root, 'prefab-handoff')
  await mkdir(destination)
  const prepared = await post('/api/index/jobs/' + job.id + '/prepare-defold', {})
  assert.equal(prepared.reused, true)
  const endpoint = '/api/index/projects/' + prepared.project.id
  const collection = '?collection=' + prepared.collections[0].id
  const preview = await post(endpoint + '/handoff-plan' + collection, { destination })
  assert.equal(preview.native.physics, '3D')
  const plan = preview.entries.find(entry => entry.source.path === model.path)
  assert.ok(plan.entry)
  assert.equal(plan.source.name, 'PhysicsPrefab.glb')
  assert.deepEqual(plan.defold.collisionIssues, ['collision-partial'])
  assert.deepEqual(plan.defold.shapes.map(shape => shape.type), shapes)
  const parts = row.exports.filter(file => file.role === 'component').map(file => file.path)
  assert.equal(parts.length > 0, !engineless)
  assert.ok(preview.entries.every(entry => !parts.includes(entry.source.path)))
  assert.ok(model.embeddedSourceTextures?.some(texture => texture.path.endsWith('/PhysicsColor.png')),
    JSON.stringify({ model, materials: data.materials, images: data.images }))
  const mapNames = ['Color', 'Surface', 'Normal', 'Occlusion', 'Emission'].map(type => 'Physics' + type + '.png')
  assert.deepEqual(new Set(model.materialBindings?.channels),
    new Set(['baseColor', 'metallicRoughness', 'normal', 'occlusion', 'emissive']))
  assert.deepEqual(new Set(model.embeddedSourceTextures.map(texture => basename(texture.path))), new Set(mapNames))
  assert.ok(preview.entries.every(entry => !mapNames.includes(entry.source.name)))
  const [primitive] = data.meshes[mesh.mesh].primitives
  assert.ok(Number.isInteger(primitive.attributes.TANGENT))
  const material = data.materials[primitive.material]
  const base = material.pbrMetallicRoughness.baseColorTexture
  const view = data.bufferViews[data.images[data.textures[base.index].source].bufferView]
  const originalColor = await readFile(join(job.result.directory, 'Source/Assets/Fixture/PhysicsColor.png'))
  assert.deepEqual(binary.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), originalColor)
  const group = await responseJson(await server.request('/api/index/assets/' + plan.source.id + '/related'), 200)
  assert.ok(group.members.some(asset => asset.name === 'bindings.json' && asset.role === 'material'))
  for (const name of mapNames) assert.ok(group.members.some(asset => asset.name === name && asset.role === 'texture'), name)
  const handoff = await post(endpoint + '/handoff' + collection, { destination, key: preview.key }, 201)
  assert.equal(handoff.native.compatibility, 'bob-build-pass')
  const generated = handoff.native.objects.find(object => object.sourceId === plan.source.id)
  assert.equal(generated.collisionShapeCount, shapes.length)
  const meshScene = handoff.native.files.find(file => file.path.endsWith('/collision-5.glb'))
  assert.ok(meshScene)
  assert.match(await readFile(join(handoff.directory, generated.collision), 'utf8'), /shape_type: TYPE_MESH/)
  assert.match(await readFile(join(handoff.directory, generated.component), 'utf8'), /textures \{ sampler:/)
  const project = join(root, 'prefab-project')
  await mkdir(project)
  const config = join(project, 'game.project')
  const originalConfig = '[project]\ntitle = Unity Prefab Probe\n[bootstrap]\nmain_collection = /probe.collectionc\n' +
    '[input]\ngame_binding = /probe.input_bindingc\n[physics]\ntype = 3D\n'
  await writeFile(config, originalConfig)
  const options = { asset: plan.source.id, editorVersion: handoff.native.bob.version, editorSha1: handoff.native.bob.sha1,
    protectedRoots: [], signal: AbortSignal.timeout(30_000) }
  await assert.rejects(() => installDefoldHandoff(handoff.directory, config,
    { ...options, editorVersion: '1.13.1', editorSha1: undefined }), { code: 'collision-needs-defold-mesh' })
  const installPlan = await installDefoldHandoff(handoff.directory, config, options)
  const installed = await installDefoldHandoff(handoff.directory, config, { ...options, key: installPlan.key })
  assert.equal(installed.editorCompatibility, 'same-engine-build')
  assert.equal(await readFile(config, 'utf8'), originalConfig)
  assert.equal(installed.objects.length, 1)
  const prototype = await readFile(join(project, installed.objects[0].slice(1)), 'utf8')
  const modelPath = /component: "(\/[^"]+\.model)"/.exec(prototype)?.[1]
  assert.ok(modelPath, prototype)
  const component = await readFile(join(project, modelPath.slice(1)), 'utf8')
  const pbr = installed.profile === 'defold-gltf-pbr-v1'
  if (handoff.native.bob.version === '1.14.1') assert.ok(pbr)
  const texturePaths = [...component.matchAll(/texture: "(\/[^"]+\.png)"/g)].map(([, path]) => path)
  assert.equal(new Set(texturePaths).size, pbr ? 5 : 1, component)
  const baseSampler = pbr ? 'PbrMetallicRoughness_baseColorTexture' : 'tex0'
  const basePath = new RegExp('sampler: "' + baseSampler + '" texture: "(/[^"]+\\.png)"').exec(component)?.[1]
  assert.ok(basePath, component)
  assert.deepEqual(await readFile(join(project, basePath.slice(1))), originalColor)
  await Promise.all([
    writeFile(join(project, 'probe.input_binding'), ''),
    writeFile(join(project, 'probe.collection'), 'name: "probe"\ninstances { id: "asset" prototype: ' +
      JSON.stringify(installed.objects[0]) + ' }\ninstances { id: "probe" prototype: "/probe.go" }\n'),
    writeFile(join(project, 'probe.go'), 'components { id: "probe" component: "/probe.script" }\n'),
    writeFile(join(project, 'probe.script'), probe(texturePaths)),
  ])
  const bundle = join(root, 'prefab-bundle')
  await run('java', ['-jar', bob, '--root', project, '--archive', '--variant', 'debug',
    '--platform', 'x86_64-win32', '--bundle-output', bundle, 'build', 'bundle'], { timeout: 120_000, windowsHide: true })
  const cwd = join(bundle, 'Unity Prefab Probe')
  const executable = (await readdir(cwd)).find(name => name.endsWith('.exe'))
  assert.ok(executable)
  const { stdout } = await run(join(cwd, executable), [], { cwd, timeout: 15_000, windowsHide: true }).catch(error => {
    throw new Error('Defold prefab runtime probe failed\n' + error.stdout + '\n' + error.stderr, { cause: error })
  })
  assert.match(stdout, /DEFOLD_PREFAB_COLLIDERS_READY/)
  assert.doesNotMatch(stdout, /ERROR:(?:SCRIPT|RESOURCE|GAMEOBJECT|RENDER|GAMESYS|PHYSICS)/)
  const sidecar = join(job.result.directory, collision.path)
  const original = await readFile(sidecar)
  const damaged = Buffer.from(original)
  damaged[damaged.indexOf('"partial"') + 1] ^= 1
  const existing = await readdir(destination)
  try {
    await writeFile(sidecar, damaged)
    await post(endpoint + '/handoff' + collection, { destination, key: preview.key }, 409)
    const revised = await post(endpoint + '/handoff-plan' + collection, { destination })
    assert.deepEqual(revised.entries.find(entry => entry.source.id === plan.source.id).defold.collisionIssues,
      ['collision-unavailable'])
    assert.deepEqual(await readdir(destination), existing)
  } finally {
    await writeFile(sidecar, original)
  }
  t.diagnostic('Bob ' + handoff.native.bob.version + ' built and ran ' + shapes.length +
    ' installed colliders with ' + texturePaths.length + ' assigned texture resources')
}

function probe(texturePaths) {
  // Test the shape positions, heights and a point beyond the X-aligned capsule center.
  const boxX = -(1.2 + 0.2 * Math.cos(Math.PI / 6) + 0.1 * Math.sin(Math.PI / 6))
  const boxZ = 0.85 - 0.2 * Math.sin(Math.PI / 6) + 0.1 * Math.cos(Math.PI / 6)
  const rays = [[boxX, boxZ, 0.3], [boxX - 0.24 * Math.cos(Math.PI / 6), boxZ - 0.24 * Math.sin(Math.PI / 6), 0.3],
    [1.2, 0.6, 0.35], [-0.27, -1.25, 0.2], [-3, -1],
    [2, -1.7, 0.45, 0.075], [2.55, -1.7],
    [-2.75, 2.5, 0.65], [-1.25, 2.5, 0.65], [-2, 3.25, 0.65], [-2, 2.5]]
  const properties = texturePaths.map((path, index) =>
    'go.property("map' + index + '", resource.texture(' + JSON.stringify(path) + '))').join('\n')
  return `${properties}
local group = { hash("asset") }
local rays = {
${rays.map(ray => '    {' + ray.join(', ') + '},').join('\n')}
}
function init(self)
    timer.delay(0.2, false, function()
        for index, ray in ipairs(rays) do
            local hit = physics.raycast(vmath.vector3(ray[1], 3, ray[2]), vmath.vector3(ray[1], -3, ray[2]), group)
            if ray[3] then
                assert(hit and math.abs(hit.position.y - ray[3]) < (ray[4] or 0.025),
                    "collider " .. index .. " did not match: " .. tostring(hit and hit.position.y))
            else
                assert(not hit, "unexpected collider at ray " .. index)
            end
        end
        for map = 0, ${texturePaths.length - 1} do
            local found = false
            for index = 0, ${texturePaths.length - 1} do
                found = found or go.get("/asset#model", "texture" .. index) == self["map" .. map]
            end
            assert(found, "Missing authored texture " .. map)
        end
        print("DEFOLD_PREFAB_COLLIDERS_READY")
        msg.post("@system:", "exit", {code = 0})
    end)
end
`
}
