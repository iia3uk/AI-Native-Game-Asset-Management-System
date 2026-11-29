import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { Matrix4, Quaternion, Vector3 } from 'three'

const run = promisify(execFile)

export async function verifyUnityPrefabDefold(t, server, root, job, row) {
  const bob = process.env.ASSET_VIEWER_DEFOLD_BOB
  assert.ok(bob, 'Configure the official Bob archive for the prefab runtime check.')
  const model = row.exports.find(file => file.role === 'prefab' && file.format === 'glb')
  assert.equal(model?.status, 'converted', JSON.stringify(row.exports))
  const collision = row.exports.find(file => file.role === 'collision-shapes')
  assert.equal(collision?.shapes, 3)
  const document = JSON.parse(await readFile(join(job.result.directory, collision.path), 'utf8'))
  assert.equal(document.status, 'partial')
  assert.equal(document.modelSha256, model.sha256)
  assert.deepEqual(document.shapes.map(shape => shape.type), ['box', 'sphere', 'capsule'])
  const glb = await readFile(join(job.result.directory, model.path))
  const data = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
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
  const prepared = await post('/api/index/jobs/' + job.id + '/prepare-defold', {}, 201)
  const endpoint = '/api/index/projects/' + prepared.project.id
  const collection = '?collection=' + prepared.collections[0].id
  const preview = await post(endpoint + '/handoff-plan' + collection, { destination })
  assert.equal(preview.native.physics, '3D')
  const plan = preview.entries.find(entry => entry.source.path === model.path)
  assert.ok(plan.entry)
  assert.equal(plan.source.name, 'PhysicsPrefab.glb')
  assert.deepEqual(plan.defold.collisionIssues, ['collision-partial'])
  assert.deepEqual(plan.defold.shapes.map(shape => shape.type), ['box', 'sphere', 'capsule'])
  const parts = row.exports.filter(file => file.role === 'component').map(file => file.path)
  assert.ok(parts.length > 0 && preview.entries.every(entry => !parts.includes(entry.source.path)))
  assert.ok(model.embeddedSourceTextures?.some(texture => texture.path.endsWith('/PhysicsColor.png')),
    JSON.stringify({ model, materials: data.materials, images: data.images }))
  assert.ok(preview.entries.every(entry => entry.source.name !== 'PhysicsColor.png'))
  const handoff = await post(endpoint + '/handoff' + collection, { destination, key: preview.key }, 201)
  assert.equal(handoff.native.compatibility, 'bob-build-pass')
  const generated = handoff.native.objects.find(object => object.sourceId === plan.source.id)
  assert.equal(generated.collisionShapeCount, 3)
  assert.match(await readFile(join(handoff.directory, generated.component), 'utf8'), /textures \{ sampler:/)
  const config = join(handoff.directory, 'game.project')
  await Promise.all([
    writeFile(config, '[project]\ntitle = Unity Prefab Probe\n[bootstrap]\nmain_collection = /probe.collectionc\n' +
      '[input]\ngame_binding = /probe.input_bindingc\n[physics]\ntype = 3D\n'),
    writeFile(join(handoff.directory, 'probe.input_binding'), ''),
    writeFile(join(handoff.directory, 'probe.collection'), 'name: "probe"\ninstances { id: "asset" prototype: ' +
      JSON.stringify('/' + generated.prototype) + ' }\ninstances { id: "probe" prototype: "/probe.go" }\n'),
    writeFile(join(handoff.directory, 'probe.go'), 'components { id: "probe" component: "/probe.script" }\n'),
    writeFile(join(handoff.directory, 'probe.script'), probe(plan.defold.shapes)),
  ])
  const bundle = join(root, 'prefab-bundle')
  await run('java', ['-jar', bob, '--root', handoff.directory, '--archive', '--variant', 'debug',
    '--platform', 'x86_64-win32', '--bundle-output', bundle, 'build', 'bundle'], { timeout: 120_000 })
  const cwd = join(bundle, 'Unity Prefab Probe')
  const executable = (await readdir(cwd)).find(name => name.endsWith('.exe'))
  assert.ok(executable)
  const { stdout } = await run(join(cwd, executable), [], { cwd, timeout: 15_000 }).catch(error => {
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
  t.diagnostic('Bob ' + handoff.native.bob.version + ' ran a Unity Prefab with three authored colliders and intact material bindings')
}

function probe(shapes) {
  // Test the shape positions, heights and a point beyond the X-aligned capsule center.
  const boxX = -(1.2 + 0.2 * Math.cos(Math.PI / 6) + 0.1 * Math.sin(Math.PI / 6))
  const boxZ = 0.85 - 0.2 * Math.sin(Math.PI / 6) + 0.1 * Math.cos(Math.PI / 6)
  const rays = [[boxX, boxZ, 0.3], [boxX - 0.24 * Math.cos(Math.PI / 6), boxZ - 0.24 * Math.sin(Math.PI / 6), 0.3],
    [1.2, 0.6, 0.35], [-0.27, -1.25, 0.2], [-3, -1]]
  assert.equal(shapes.length, 3)
  return `local group = { hash("asset") }
local rays = {
${rays.map(ray => '    {' + ray.join(', ') + '},').join('\n')}
}
function init(self)
    timer.delay(0.2, false, function()
        for index, ray in ipairs(rays) do
            local hit = physics.raycast(vmath.vector3(ray[1], 3, ray[2]), vmath.vector3(ray[1], -3, ray[2]), group)
            if ray[3] then
                assert(hit and math.abs(hit.position.y - ray[3]) < 0.025, "collider " .. index .. " did not match")
            else
                assert(not hit, "trigger became solid")
            end
        end
        print("DEFOLD_PREFAB_COLLIDERS_READY")
        msg.post("@system:", "exit", {code = 0})
    end)
end
`
}
