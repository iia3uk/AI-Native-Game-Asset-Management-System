import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { bundleGlbParts } from '../core/conversion/unity/bundle-glb-parts.mjs'
import { installDefoldHandoff } from '../core/engines/defold/editor/install.mjs'
import { createUnityModelRemapFixture } from './fixtures/unity-model-remap.mjs'
import { startServer, testDirectory } from './server-fixture.mjs'

const run = promisify(execFile)

test('a real Unity FBX remap reaches the catalog, automatic Defold collection and model texture at runtime', {
  skip: process.env.ASSET_VIEWER_TEST_UNITY_REMAP !== '1', timeout: 270_000,
}, async t => {
  const bob = process.env.ASSET_VIEWER_DEFOLD_BOB
  assert.ok(bob)
  const root = await testDirectory(t)
  const { path, blender, color } = await createUnityModelRemapFixture(root)
  const archive = await readFile(path)
  const inbox = join(root, 'inbox')
  const destination = join(root, 'delivery')
  await Promise.all([mkdir(inbox), mkdir(destination)])
  const env = { ASSET_VIEWER_BLENDER: blender }
  const packaged = process.env.ASSET_VIEWER_TEST_PACKAGED_DIR
  const app = packaged ? await startServer(root, { ...env, ELECTRON_RUN_AS_NODE: '1' }, {
    executable: join(resolve(packaged), 'Asset Viewer.exe'),
    entry: join(resolve(packaged), 'resources/app.asar/server.mjs'),
  }) : await startServer(root, env)
  async function json(pending) {
    const response = await pending
    const body = await response.json()
    assert.ok(response.ok, JSON.stringify(body))
    return body
  }
  let delivery
  const watched = join(inbox, 'Mapped.unitypackage')
  try {
    const automation = '/api/index/automation'
    const { library } = await json(app.post('/api/index/libraries', { path: inbox }))
    const saved = await json(app.post(automation, {
      libraryId: library.id, revision: 0, enabled: true, defoldDestination: destination,
      settings: { formats: ['unitypackage'], exportFormats: 'glb', previews: false, duplicates: false },
    }))
    async function wait(predicate) {
      const until = Date.now() + 90_000
      do {
        const { runs } = await json(app.request(automation + '?library=' + library.id))
        const row = runs.find(row => row.finishedAt && predicate(row))
        if (row) return row
        await delay(180)
      } while (Date.now() < until)
      assert.fail('The Unity FBX workflow did not finish')
    }
    assert.equal((await wait(row => row.id === saved.runs[0].id)).phase, 'complete')
    await rename(path, watched)
    const finished = await wait(row => row.trigger === 'change')
    assert.equal(finished.phase, 'complete', JSON.stringify(finished.report))
    assert.deepEqual(finished.report.defold.issues, [])
    delivery = finished.report.defold.projects.flatMap(project => project.exports)[0]
    assert.equal(delivery.compatibility, 'bob-build-pass')
    assert.equal(delivery.objects, 1)
    const { jobs } = await json(app.request(automation + '/' + finished.id + '/jobs'))
    const id = jobs.find(job => job.type === 'package-import').id
    const { job } = await json(app.request('/api/index/jobs/' + id))
    const { directory } = job.result
    const { assets } = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'))
    const entry = assets.find(row => row.sourcePath.endsWith('/Mapped.fbx'))
    const artifact = entry.exports.find(file => file.format === 'glb')
    assert.equal(artifact.method, 'blender+unity-material-remap')
    assert.equal(artifact.materialBindings.status, 'bound', JSON.stringify(artifact))
    assert.deepEqual(new Set(artifact.materialBindings.channels),
      new Set(['baseColor', 'metallicRoughness', 'normal', 'occlusion', 'emissive']))
    assert.equal(artifact.embeddedSourceTextures.length, 5)
    const { document, data } = bundleGlbParts(await readFile(join(directory, artifact.path)))
    const colorMap = document.materials[0].pbrMetallicRoughness.baseColorTexture
    const view = document.bufferViews[document.images[document.textures[colorMap.index].source].bufferView]
    assert.deepEqual(data.subarray(view.byteOffset, view.byteOffset + view.byteLength), color)
    const handoff = JSON.parse(await readFile(join(delivery.directory, 'asset-viewer-handoff.json'), 'utf8'))
    const [source] = handoff.entries
    const group = await json(app.request('/api/index/assets/' + source.source.id + '/related'))
    assert.ok(group.members.some(member => member.role === 'material' && member.name === 'bindings.json'))
    assert.ok(group.members.some(member => member.role === 'texture' && member.name === 'VerifiedColor.png'))
  } finally { await app.close() }
  assert.deepEqual(await readFile(watched), archive)
  const project = join(root, 'Defold')
  await mkdir(project)
  const config = join(project, 'game.project')
  const settings = '[project]\ntitle = Unity Remap Probe\n[bootstrap]\nmain_collection = /probe.collectionc\n' +
    '[input]\ngame_binding = /probe.input_bindingc\n'
  await writeFile(config, settings)
  const options = { editorVersion: delivery.bob.version, editorSha1: delivery.bob.sha1, protectedRoots: [inbox],
    signal: AbortSignal.timeout(30_000) }
  const preview = await installDefoldHandoff(delivery.directory, config, options)
  const installed = await installDefoldHandoff(delivery.directory, config, { ...options, key: preview.key })
  assert.equal(installed.editorCompatibility, 'same-engine-build')
  assert.equal(await readFile(config, 'utf8'), settings)
  const [prototype] = installed.objects
  const component = /component: "(\/[^"]+\.model)"/.exec(await readFile(join(project, prototype.slice(1)), 'utf8'))?.[1]
  assert.ok(component)
  const model = await readFile(join(project, component.slice(1)), 'utf8')
  const pbr = installed.profile === 'defold-gltf-pbr-v1'
  if (delivery.bob.version === '1.14.1') assert.ok(pbr)
  const baseSampler = pbr ? 'PbrMetallicRoughness_baseColorTexture' : 'tex0'
  const texture = new RegExp('sampler: "' + baseSampler + '" texture: "(/[^"]+\\.png)"').exec(model)?.[1]
  assert.ok(texture, model)
  assert.deepEqual(await readFile(join(project, texture.slice(1))), color)
  if (pbr) {
    for (const sampler of ['PbrMetallicRoughness_metallicRoughnessTexture', 'PbrMaterial_normalTexture',
      'PbrMaterial_occlusionTexture', 'PbrMaterial_emissiveTexture']) assert.ok(model.includes(sampler), model)
  }
  const texturePaths = [...model.matchAll(/texture: "(\/[^"]+\.png)"/g)].map(([, path]) => path)
  const expectedMaps = pbr ? 5 : 1
  assert.equal(new Set(texturePaths).size, expectedMaps)
  const properties = texturePaths.map((path, index) => 'go.property("map' + index + '", resource.texture(' + JSON.stringify(path) + '))')
  await Promise.all([
    writeFile(join(project, 'probe.input_binding'), ''),
    writeFile(join(project, 'probe.go'), 'components { id: "probe" component: "/probe.script" }\n'),
    writeFile(join(project, 'probe.collection'), 'name: "probe"\ninstances { id: "asset" prototype: ' +
      JSON.stringify(prototype) + ' }\ninstances { id: "probe" prototype: "/probe.go" }\n'),
    writeFile(join(project, 'probe.script'), properties.join('\n') + '\n' +
      'function init(self)\n timer.delay(0.2, false, function()\n' +
      '  local actual = {}\n  for i = 0, ' + (expectedMaps - 1) + ' do actual[i] = go.get("/asset#model", "texture" .. i) end\n' +
      '  for i = 0, ' + (expectedMaps - 1) + ' do\n    local found = false\n' +
      '    for j = 0, ' + (expectedMaps - 1) + ' do found = found or actual[j] == self["map" .. i] end\n' +
      '    assert(found, "Texture " .. i .. " missing from the loaded model")\n  end\n' +
      '  print("DEFOLD_UNITY_REMAP_READY")\n  msg.post("@system:", "exit", {code = 0})\n end)\nend\n'),
  ])
  const bundle = join(root, 'Bundle')
  await run('java', ['-jar', bob, '--root', project, '--archive', '--variant', 'debug',
    '--platform', 'x86_64-win32', '--bundle-output', bundle, 'build', 'bundle'], { timeout: 120_000, windowsHide: true })
  const cwd = join(bundle, 'Unity Remap Probe')
  const executable = (await readdir(cwd)).find(name => name.endsWith('.exe'))
  assert.ok(executable)
  const { stdout } = await run(join(cwd, executable), [], { cwd, windowsHide: true, timeout: 15_000 }).catch(error => {
    throw new Error(String(error.stdout) + '\n' + String(error.stderr), { cause: error })
  })
  assert.match(stdout, /DEFOLD_UNITY_REMAP_READY/)
  assert.doesNotMatch(stdout, /ERROR:(?:SCRIPT|GAMEOBJECT|RESOURCE|RENDER|GAMESYS)/)
  t.diagnostic('Bob ' + delivery.bob.version + ' built and ran the installed model with ' + expectedMaps + ' assigned texture resources')
})
