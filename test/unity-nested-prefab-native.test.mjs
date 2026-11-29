import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { bundleGlbParts } from '../core/conversion/unity/bundle-glb-parts.mjs'
import { installDefoldHandoff } from '../core/engines/defold/editor/install.mjs'
import { locateUnityBridge } from '../core/engines/unity/bridge/run.mjs'
import { autoImportUnityPrefab } from './fixtures/defold-unity-prefab.mjs'
import { createNestedPrefabFixture } from './fixtures/unity-bridge.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const run = promisify(execFile)
const json = async path => JSON.parse(await readFile(path, 'utf8'))
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.0001, actual + ' ≠ ' + expected)

test('real nested and variant Unity Prefabs reach Defold without launching Unity during import', {
  skip: process.env.ASSET_VIEWER_TEST_NESTED_PREFABS !== '1', timeout: 240_000,
}, async t => {
  const bob = process.env.ASSET_VIEWER_DEFOLD_BOB
  assert.ok(bob)
  const root = await testDirectory(t)
  const version = process.env.ASSET_VIEWER_TEST_UNITY_VERSION ?? '6000.3.10f1'
  const { editor } = await locateUnityBridge(version, { exact: true })
  assert.ok(editor)
  const packagePath = await createNestedPrefabFixture(root, editor)
  const input = await readFile(packagePath)
  const packaged = process.env.ASSET_VIEWER_TEST_PACKAGED_DIR
  const server = packaged ? await startServer(root, { ELECTRON_RUN_AS_NODE: '1' }, {
    executable: join(resolve(packaged), 'Asset Viewer.exe'),
    entry: join(resolve(packaged), 'resources/app.asar/server.mjs'),
  }) : await startServer(root)
  let delivery, outer, colors
  try {
    const { job, deliveries, path } = await autoImportUnityPrefab(server, root, packagePath, '', { collisionShapes: 6 })
    assert.deepEqual(await readFile(path), input)
    assert.equal(deliveries.length, 1)
    delivery = deliveries[0]
    const directory = job.result.directory
    const { assets } = await json(join(directory, 'manifest.json'))
    const row = name => assets.find(asset => asset.sourcePath.endsWith('/' + name))
    const model = name => row(name + '.prefab').exports.find(file => file.role === 'prefab' && file.format === 'glb')
    for (const name of ['Panel', 'Group', 'Outer', 'Variant']) {
      assert.equal(model(name)?.status, 'converted', JSON.stringify(row(name + '.prefab').exports))
      assert.equal(model(name).method, 'unity-text-prefab')
    }
    outer = model('Outer')
    const { document } = bundleGlbParts(await readFile(join(directory, outer.path)))
    assert.deepEqual(document.nodes.map(node => node.name), ['Outer', 'OuterGroup', 'Left', 'Geometry', 'Right', 'Geometry'])
    assert.deepEqual(document.nodes[1].translation.map(value => value || 0), [-8, 0, 0])
    near(document.nodes[1].rotation[1], -1)
    assert.equal(document.nodes[4].scale[0], 2)
    assert.deepEqual(document.nodes.filter(node => node.mesh !== undefined).map(node => {
      const id = document.meshes[node.mesh].primitives[0].material
      return document.materials[id].name
    }), ['PanelBlue.mat', 'PanelRed.mat'].map(name => 'Unity ' + row(name).id + ':2100000'))
    assert.deepEqual(new Set(outer.embeddedSourceTextures.map(item => item.path.split('/').at(-1))),
      new Set(['PanelBlue.png', 'PanelRed.png']))
    const { document: variant } = bundleGlbParts(await readFile(join(directory, model('Variant').path)))
    assert.equal(variant.nodes[0].scale[0], 3)
    const { shapes, modelSha256 } = await json(join(directory, row('Outer.prefab').exports
      .find(file => file.role === 'collision-shapes').path))
    assert.equal(modelSha256, outer.sha256)
    near(shapes[0].center[0], 5)
    near(shapes[1].center[0], 8)
    near(shapes[1].size[0], 1)
    const handoff = await json(join(delivery.directory, 'asset-viewer-handoff.json'))
    outer = handoff.entries.find(entry => entry.source.path === outer.path).source
    colors = await Promise.all(['PanelBlue.png', 'PanelRed.png'].map(name => readFile(join(directory, row(name).output))))
  } finally { await server.close() }

  const project = join(root, 'Defold')
  await mkdir(project)
  const config = join(project, 'game.project')
  const settings = '[project]\ntitle = Nested Prefab Probe\n[bootstrap]\nmain_collection = /probe.collectionc\n' +
    '[input]\ngame_binding = /probe.input_bindingc\n[physics]\ntype = 3D\n'
  await writeFile(config, settings)
  const options = { asset: outer.id, editorVersion: delivery.bob.version, editorSha1: delivery.bob.sha1,
    protectedRoots: [], signal: AbortSignal.timeout(60_000) }
  const plan = await installDefoldHandoff(delivery.directory, config, options)
  const installed = await installDefoldHandoff(delivery.directory, config, { ...options, key: plan.key })
  assert.equal(await readFile(config, 'utf8'), settings)
  const [prototype] = installed.objects
  const text = await readFile(join(project, prototype.slice(1)), 'utf8')
  const model = /component: "(\/[^"]+\.model)"/.exec(text)[1]
  const materials = await readFile(join(project, model.slice(1)), 'utf8')
  const sampler = installed.profile === 'defold-gltf-pbr-v1' ? 'PbrMetallicRoughness_baseColorTexture' : 'tex0'
  const maps = [...materials.matchAll(new RegExp('sampler: "' + sampler + '" texture: "(/[^"]+\\.png)"', 'g'))]
  assert.equal(maps.length, 2)
  for (const [i, [, path]] of maps.entries()) assert.deepEqual(await readFile(join(project, path.slice(1))), colors[i])
  await Promise.all([
    writeFile(join(project, 'probe.input_binding'), ''),
    writeFile(join(project, 'probe.go'), 'components { id: "probe" component: "/probe.script" }\n'),
    writeFile(join(project, 'probe.collection'), 'name: "probe"\ninstances { id: "asset" prototype: ' +
      JSON.stringify(prototype) + ' }\ninstances { id: "probe" prototype: "/probe.go" }\n'),
    writeFile(join(project, 'probe.script'), [
      'local function ray(x)',
      '    return physics.raycast(vmath.vector3(x, 2, 0), vmath.vector3(x, -2, 0), { hash("asset") })',
      'end',
      'function init()',
      '    timer.delay(0.2, false, function()',
      '        assert(ray(-5) and ray(-8), "Missing nested colliders")',
      '        assert(ray(-8.4) and not ray(-5.4), "Incorrect instance scale")',
      '        assert(not ray(-6.5) and not ray(8), "Incorrect nested transforms")',
      '        print("ASSET_VIEWER_NESTED_PREFAB_READY")',
      '        msg.post("@system:", "exit", { code = 0 })',
      '    end)',
      'end',
    ].join('\n')),
  ])
  const output = join(root, 'bundle')
  await run('java', ['-jar', bob, '--root', project, '--platform', 'x86_64-win32', '--archive', '--variant', 'debug',
    '--bundle-output', output, 'build', 'bundle'], { timeout: 120_000 })
  const [game] = (await readdir(output, { withFileTypes: true })).filter(entry => entry.isDirectory())
  assert.ok(game)
  const cwd = join(output, game.name)
  const executable = (await readdir(cwd)).find(name => name.endsWith('.exe'))
  assert.ok(executable)
  const result = await run(join(cwd, executable), [], { cwd, timeout: 20_000 })
  assert.match(result.stdout, /ASSET_VIEWER_NESTED_PREFAB_READY/)
  assert.doesNotMatch(result.stdout, /ERROR:(?:SCRIPT|RESOURCE|GAMEOBJECT|RENDER|GAMESYS)/)
  t.diagnostic('Unity ' + version + ' package → Bob ' + delivery.bob.version + ' → authored collider hits and misses.')
})
