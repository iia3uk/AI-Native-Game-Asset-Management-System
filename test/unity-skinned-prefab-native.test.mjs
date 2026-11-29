import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { AnimationMixer, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { encodeGlb } from '../core/conversion/glb.mjs'
import { bundleGlbParts } from '../core/conversion/unity/bundle-glb-parts.mjs'
import { installDefoldHandoff } from '../core/engines/defold/editor/install.mjs'
import { locateUnityBridge } from '../core/engines/unity/bridge/run.mjs'
import { autoImportUnityPrefab } from './fixtures/defold-unity-prefab.mjs'
import { createSkinnedPrefabFixture } from './fixtures/unity-bridge.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const run = promisify(execFile)
const json = async path => JSON.parse(await readFile(path, 'utf8'))
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-5, actual + ' != ' + expected)

async function verifyDeformation(document, data) {
  for (const material of document.materials) delete material.pbrMetallicRoughness.baseColorTexture
  delete document.images
  delete document.textures
  delete document.samplers
  const binary = Uint8Array.from(encodeGlb(document, [data], data.length)).buffer
  const { scene, animations: [clip] } = await new GLTFLoader().parseAsync(binary, '')
  const section = scene.getObjectByProperty('isSkinnedMesh', true)
  const vertex = () => section.getVertexPosition(3, new Vector3())
  scene.updateMatrixWorld(true)
  const rest = vertex()
  const mixer = new AnimationMixer(scene)
  mixer.clipAction(clip).play()
  mixer.setTime(0.5)
  scene.updateMatrixWorld(true)
  const delta = vertex().sub(rest)
  const angle = Math.PI / 12
  near(delta.x, 0.75 * (-0.4 + 1 - Math.cos(angle) + Math.sin(angle)))
  near(delta.y, 0.75 * (0.2 - 1 + Math.cos(angle) + Math.sin(angle)))
  near(delta.z, 0)
}

test('a Unity text package restores an animated skin and plays its authored bone curve in Defold', {
  skip: process.env.ASSET_VIEWER_TEST_SKINNED_PREFABS !== '1', timeout: 240_000,
}, async t => {
  const bob = process.env.ASSET_VIEWER_DEFOLD_BOB
  assert.ok(bob)
  const root = await testDirectory(t)
  const version = process.env.ASSET_VIEWER_TEST_UNITY_VERSION ?? '6000.3.10f1'
  const { editor } = await locateUnityBridge(version, { exact: true })
  assert.ok(editor)
  const packagePath = await createSkinnedPrefabFixture(root, editor)
  const input = await readFile(packagePath)
  const packaged = process.env.ASSET_VIEWER_TEST_PACKAGED_DIR
  const server = packaged ? await startServer(root, { ELECTRON_RUN_AS_NODE: '1' }, {
    executable: join(resolve(packaged), 'Asset Viewer.exe'),
    entry: join(resolve(packaged), 'resources/app.asar/server.mjs'),
  }) : await startServer(root)
  let delivery, source, color
  try {
    const { job, deliveries, path } = await autoImportUnityPrefab(server, root, packagePath, '', { collisionShapes: 0 })
    assert.deepEqual(await readFile(path), input)
    assert.equal(deliveries.length, 1)
    delivery = deliveries[0]
    const directory = job.result.directory
    const { assets } = await json(join(directory, 'manifest.json'))
    const row = name => assets.find(asset => asset.sourcePath.endsWith('/' + name))
    const artifact = row('Character.prefab').exports.find(file => file.role === 'prefab' && file.format === 'glb')
    assert.equal(artifact?.status, 'converted', JSON.stringify(row('Character.prefab').exports))
    assert.equal(artifact.method, 'unity-text-prefab')
    assert.ok(artifact.embeddedSourceTextures[0].path.endsWith('/Fabric.png'))
    color = await readFile(join(directory, row('Fabric.png').output))
    const { document, data } = bundleGlbParts(await readFile(join(directory, artifact.path)))
    const [skin] = document.skins
    assert.deepEqual(skin.joints.map(node => document.nodes[node].name), ['Skeleton', 'Arm'])
    const bind = document.bufferViews[document.accessors[skin.inverseBindMatrices].bufferView].byteOffset
    near(data.readFloatLE(bind + 56), 0.25)
    near(data.readFloatLE(bind + 64 + 52), -1)
    const [clip] = document.animations
    assert.equal(clip.name, 'Raise')
    assert.deepEqual(clip.channels.map(({ target }) => [document.nodes[target.node].name, target.path]),
      [['Arm', 'translation'], ['Arm', 'rotation']])
    await verifyDeformation(document, data)
    const handoff = await json(join(delivery.directory, 'asset-viewer-handoff.json'))
    source = handoff.entries.find(entry => entry.source.path === artifact.path).source
    const object = handoff.native.objects.find(entry => entry.sourceId === source.id)
    assert.ok(object.skinned && object.animations)
    assert.equal(object.defaultAnimation, 'Character')
    assert.equal(object.animationSamples.tracks, 2)
    assert.ok(object.animationSamples.keys > 4)
  } finally { await server.close() }

  const project = join(root, 'Defold')
  await mkdir(project)
  const config = join(project, 'game.project')
  const settings = '[project]\ntitle = Animated Prefab Probe\n[bootstrap]\nmain_collection = /probe.collectionc\n' +
    '[input]\ngame_binding = /probe.input_bindingc\n'
  await writeFile(config, settings)
  const options = { asset: source.id, editorVersion: delivery.bob.version, editorSha1: delivery.bob.sha1,
    protectedRoots: [], signal: AbortSignal.timeout(60_000) }
  const plan = await installDefoldHandoff(delivery.directory, config, options)
  const installed = await installDefoldHandoff(delivery.directory, config, { ...options, key: plan.key })
  assert.equal(await readFile(config, 'utf8'), settings)
  const [prototype] = installed.objects
  const text = await readFile(join(project, prototype.slice(1)), 'utf8')
  const model = /component: "(\/[^"]+\.model)"/.exec(text)[1]
  const materials = await readFile(join(project, model.slice(1)), 'utf8')
  const sampler = installed.profile === 'defold-gltf-pbr-v1' ? 'PbrMetallicRoughness_baseColorTexture' : 'tex0'
  const colorPath = new RegExp('sampler: "' + sampler + '" texture: "(/[^"]+\\.png)"').exec(materials)[1]
  assert.deepEqual(await readFile(join(project, colorPath.slice(1))), color)
  await Promise.all([
    writeFile(join(project, 'probe.input_binding'), ''),
    writeFile(join(project, 'probe.go'), 'components { id: "probe" component: "/probe.script" }\n'),
    writeFile(join(project, 'probe.collection'), 'name: "probe"\ninstances { id: "asset" prototype: ' +
      JSON.stringify(prototype) + ' }\ninstances { id: "probe" prototype: "/probe.go" }\n'),
    writeFile(join(project, 'probe.script'), [
      'function init()',
      '    local model_url = "/asset#model"',
      '    model.play_anim(model_url, "Character", go.PLAYBACK_LOOP_FORWARD)',
      '    timer.delay(0.4, false, function()',
      '        assert(go.get(model_url, "animation") == hash("Character"))',
      '        local cursor = go.get(model_url, "cursor")',
      '        assert(cursor > 0.1 and cursor < 0.9, cursor)',
      '        local arm = model.get_go(model_url, "Arm")',
      '        local p = go.get_position(arm)',
      '        local r = go.get_rotation(arm)',
      '        print("ASSET_VIEWER_SKIN_POSE", cursor, p.x, p.y, p.z, r.z)',
      '        assert(math.abs(p.x + 0.8 * cursor) < 0.04 and math.abs(p.y - 1 - 0.4 * cursor) < 0.04, "Incorrect arm pose")',
      '        assert(math.abs(r.z + math.sin(math.pi * cursor / 12)) < 0.025, "Incorrect arm rotation")',
      '        print("ASSET_VIEWER_SKINNED_PREFAB_READY")',
      '        msg.post("@system:", "exit", { code = 0 })',
      '    end)',
      'end',
    ].join('\n')),
  ])
  const output = join(root, 'bundle')
  await run('java', ['-jar', bob, '--root', project, '--platform', 'x86_64-win32', '--archive', '--variant', 'debug',
    '--bundle-output', output, 'build', 'bundle'], { timeout: 120_000 })
  const [game] = (await readdir(output, { withFileTypes: true })).filter(entry => entry.isDirectory())
  const cwd = join(output, game.name)
  const executable = (await readdir(cwd)).find(name => name.endsWith('.exe'))
  assert.ok(executable)
  let result
  try { result = await run(join(cwd, executable), [], { cwd, timeout: 20_000 }) }
  catch (error) { throw new Error('Defold skin runtime probe failed\n' + error.stdout + '\n' + error.stderr, { cause: error }) }
  assert.match(result.stdout, /ASSET_VIEWER_SKINNED_PREFAB_READY/)
  assert.doesNotMatch(result.stdout, /ERROR:(?:SCRIPT|RESOURCE|GAMEOBJECT|RENDER|GAMESYS)/)
  t.diagnostic('Unity ' + version + ' → Bob ' + delivery.bob.version + ' · ' +
    result.stdout.split(/\r?\n/).find(line => line.includes('ASSET_VIEWER_SKIN_POSE')))
})
