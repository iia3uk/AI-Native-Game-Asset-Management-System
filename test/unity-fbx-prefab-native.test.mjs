import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { analyzeGltf } from '../core/analysis/model-analysis.mjs'
import { bundleGlbParts } from '../core/conversion/unity/bundle-glb-parts.mjs'
import { installDefoldHandoff } from '../core/engines/defold/editor/install.mjs'
import { autoImportUnityPrefab } from './fixtures/defold-unity-prefab.mjs'
import { createUnityModelRemapFixture } from './fixtures/unity-model-remap.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const run = promisify(execFile)
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

test('native Unity FBX Prefabs retain authored scale and populate a Defold collection without covered models', {
  skip: process.env.ASSET_VIEWER_TEST_FBX_PREFABS !== '1', timeout: 270_000,
}, async t => {
  const bob = process.env.ASSET_VIEWER_DEFOLD_BOB
  assert.ok(bob)
  const root = await testDirectory(t)
  const fixture = await createUnityModelRemapFixture(root, { prefabs: true })
  const bytes = await readFile(fixture.path)
  const env = { ASSET_VIEWER_BLENDER: fixture.blender }
  const packaged = process.env.ASSET_VIEWER_TEST_PACKAGED_DIR
  const app = packaged ? await startServer(root, { ...env, ELECTRON_RUN_AS_NODE: '1' }, {
    executable: join(resolve(packaged), 'Asset Viewer.exe'),
    entry: join(resolve(packaged), 'resources/app.asar/server.mjs'),
  }) : await startServer(root, env)
  let delivery
  let mapped
  try {
    const { job, deliveries, path } = await autoImportUnityPrefab(app, root, fixture.path, fixture.unity, { collisionShapes: 1 })
    assert.deepEqual(await readFile(path), bytes)
    assert.equal(deliveries.length, 1)
    delivery = deliveries[0]
    const { directory } = job.result
    const { assets } = await readJson(join(directory, 'manifest.json'))
    const source = name => assets.find(item => item.sourcePath.endsWith('/' + name))
    const prefab = name => source(name).exports.find(file => file.role === 'prefab' && file.format === 'glb')
    mapped = prefab('MappedInstance.prefab')
    const standalone = source('Mapped.fbx')
    assert.equal(mapped.status, 'converted')
    assert.equal(mapped.materialBindings?.status, 'bound', JSON.stringify(mapped))
    assert.deepEqual(new Set(mapped.materialBindings.channels),
      new Set(['baseColor', 'metallicRoughness', 'normal', 'occlusion', 'emissive']))
    assert.equal(mapped.embeddedSourceTextures.length, 5)
    const component = source('MappedInstance.prefab').exports.find(file => file.role === 'component' && file.format === 'glb')
    assert.equal(component.unityGUID, standalone.id)
    assert.ok(component.unityFileID)
    assert.deepEqual(mapped.ownedSourceModels, [{ guid: standalone.id, sha256: standalone.hash,
      fileIDs: [component.unityFileID], triangles: 12 }])
    assert.equal(prefab('PartialInstance.prefab').ownedSourceModels, undefined)
    const raw = standalone.exports.find(file => file.format === 'glb')
    assert.equal(raw.status, 'converted')
    assert.ok((await readFile(join(directory, raw.path))).length > 20)
    const { document, data } = bundleGlbParts(await readFile(join(directory, mapped.path)))
    const paint = document.materials.find(material => material.name === 'AssignedPaint')
    const baseColor = paint.pbrMetallicRoughness.baseColorTexture
    const baseView = document.bufferViews[document.images[document.textures[baseColor.index].source].bufferView]
    assert.deepEqual(data.subarray(baseView.byteOffset, baseView.byteOffset + baseView.byteLength), fixture.color)
    assert.ok(paint.pbrMetallicRoughness.metallicRoughnessTexture && paint.normalTexture &&
      paint.occlusionTexture && paint.emissiveTexture, JSON.stringify(paint))
    assert.ok(document.nodes.some(node => node.name === 'OffsetMesh' && node.mesh !== undefined))
    const { metrics } = analyzeGltf(document, true, () => {})
    assert.ok(Math.abs(metrics.bounds.min[0] + 2.5) < 0.005, JSON.stringify(metrics.bounds))
    assert.ok(Math.abs(metrics.bounds.size[0] - 2) < 0.005, JSON.stringify(metrics.bounds))
    const collision = source('MappedInstance.prefab').exports.find(file => file.role === 'collision-shapes')
    const { shapes: [hull] } = await readJson(join(directory, collision.path))
    assert.equal(hull.type, 'hull')
    assert.ok(Math.abs(hull.center[0] - 1.5) < 0.005)
    const hullX = hull.vertices.filter((_, position) => position % 3 === 0)
    assert.ok(Math.abs(Math.max(...hullX) - 1) < 0.005 && Math.abs(Math.min(...hullX) + 1) < 0.005)
    const handoff = await readJson(join(delivery.directory, 'asset-viewer-handoff.json'))
    assert.deepEqual(handoff.entries.map(entry => entry.source.name).sort(),
      ['MappedInstance.glb', 'Multi.glb', 'PartialInstance.glb'])
    const found = handoff.entries.find(entry => entry.source.path === mapped.path)
    assert.ok(found, JSON.stringify(handoff.entries))
    mapped = found.source
    const related = await app.request('/api/index/assets/' + mapped.id + '/related')
    const group = await related.json()
    assert.equal(related.status, 200, JSON.stringify(group))
    assert.ok(group.members.some(member => member.role === 'material' && member.name === 'bindings.json'))
    for (const name of ['VerifiedColor.png', 'Normal.png', 'Surface.png', 'Occlusion.png', 'Emission.png']) {
      assert.ok(group.members.some(member => member.role === 'texture' && member.name === name), name)
    }
  } finally { await app.close() }

  const project = join(root, 'Defold')
  await mkdir(project)
  const config = join(project, 'game.project')
  const settings = '[project]\ntitle = Unity FBX Prefab Probe\n[bootstrap]\nmain_collection = /probe.collectionc\n' +
    '[input]\ngame_binding = /probe.input_bindingc\n[physics]\ntype = 3D\n'
  await writeFile(config, settings)
  const options = { asset: mapped.id, editorVersion: delivery.bob.version, editorSha1: delivery.bob.sha1,
    protectedRoots: [], signal: AbortSignal.timeout(30_000) }
  const preview = await installDefoldHandoff(delivery.directory, config, options)
  const installed = await installDefoldHandoff(delivery.directory, config, { ...options, key: preview.key })
  assert.equal(installed.editorCompatibility, 'same-engine-build')
  assert.equal(await readFile(config, 'utf8'), settings)
  assert.equal(installed.objects.length, 1)
  const prototype = await readFile(join(project, installed.objects[0].slice(1)), 'utf8')
  const component = /component: "(\/[^"]+\.model)"/.exec(prototype)?.[1]
  assert.ok(component, prototype)
  const model = await readFile(join(project, component.slice(1)), 'utf8')
  const pbr = installed.profile === 'defold-gltf-pbr-v1'
  if (delivery.bob.version === '1.14.1') assert.ok(pbr)
  const texturePaths = [...model.matchAll(/texture: "(\/[^"]+\.png)"/g)].map(([, path]) => path)
  const expectedMaps = pbr ? 5 : 1
  assert.equal(new Set(texturePaths).size, expectedMaps, model)
  const baseSampler = pbr ? 'PbrMetallicRoughness_baseColorTexture' : 'tex0'
  const basePath = new RegExp('sampler: "' + baseSampler + '" texture: "(/[^"]+\\.png)"').exec(model)?.[1]
  assert.ok(basePath, model)
  assert.deepEqual(await readFile(join(project, basePath.slice(1))), fixture.color)
  const properties = texturePaths.map((path, index) =>
    'go.property("map' + index + '", resource.texture(' + JSON.stringify(path) + '))').join('\n')
  await Promise.all([
    writeFile(join(project, 'probe.input_binding'), ''),
    writeFile(join(project, 'probe.go'), 'components { id: "probe" component: "/probe.script" }\n'),
    writeFile(join(project, 'probe.collection'), 'name: "probe"\ninstances { id: "asset" prototype: ' +
      JSON.stringify(installed.objects[0]) + ' }\ninstances { id: "probe" prototype: "/probe.go" }\n'),
    writeFile(join(project, 'probe.script'), `${properties}
local group = { hash("asset") }
local function ray(x)
    return physics.raycast(vmath.vector3(x, 3, 0), vmath.vector3(x, -3, 0), group)
end
function init(self)
    timer.delay(0.2, false, function()
        local hit = ray(-2.35)
        assert(hit and math.abs(hit.position.y - 1) < 0.1, "Unexpected collider height: " .. tostring(hit and hit.position.y))
        assert(not ray(-2.65), "Collider exceeds its authored bounds")
        for expected = 0, ${expectedMaps - 1} do
            local found = false
            for i = 0, ${expectedMaps - 1} do found = found or go.get("/asset#model", "texture" .. i) == self["map" .. expected] end
            assert(found, "The model is missing an authored texture")
        end
        print("DEFOLD_SCALED_FBX_PREFAB_READY")
        msg.post("@system:", "exit", {code = 0})
    end)
end
`),
  ])
  const bundle = join(root, 'Bundle')
  await run('java', ['-jar', bob, '--root', project, '--archive', '--variant', 'debug',
    '--platform', 'x86_64-win32', '--bundle-output', bundle, 'build', 'bundle'], { timeout: 120_000, windowsHide: true })
  const cwd = join(bundle, 'Unity FBX Prefab Probe')
  const executable = (await readdir(cwd)).find(name => name.endsWith('.exe'))
  assert.ok(executable)
  const { stdout } = await run(join(cwd, executable), [], { cwd, windowsHide: true, timeout: 15_000 }).catch(error => {
    throw new Error(String(error.stdout) + '\n' + String(error.stderr), { cause: error })
  })
  assert.match(stdout, /DEFOLD_SCALED_FBX_PREFAB_READY/)
  assert.doesNotMatch(stdout, /ERROR:(?:SCRIPT|RESOURCE|GAMEOBJECT|RENDER|GAMESYS|PHYSICS)/)
  t.diagnostic('Unity ' + fixture.unity + ' resolved exact FBX references and Defold ' + delivery.bob.version +
    ' ran the scaled collider with ' + expectedMaps + ' verified texture resources')
})
