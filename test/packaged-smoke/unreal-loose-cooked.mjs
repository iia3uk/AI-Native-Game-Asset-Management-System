import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { test } from 'node:test'
import { cookedMaterial } from '../fixtures/unreal-cooked-material.mjs'
import { cookedSoundWave } from '../fixtures/unreal-cooked-soundwave.mjs'
import { cookedStaticMesh } from '../fixtures/unreal-cooked-static-mesh.mjs'
import { cookedTexture } from '../fixtures/unreal-cooked-texture.mjs'
import { readPngRgb } from '../../core/files/png-rgb.mjs'
import { rgbaSourceRows, sourceArtPackage, sourceArtPng } from '../fixtures/unreal-source-texture.mjs'
import { zenOgg } from '../fixtures/unreal-zen-audio.mjs'
import { testDirectory } from '../server-fixture.mjs'

const run = promisify(execFile)
const packaged = resolve(process.env.ASSET_VIEWER_TEST_PACKAGED_DIR || 'release/win-unpacked')

test('The packaged workflow converts a grouped Unreal Content folder and stages its Defold objects', { timeout: 80_000 }, async t => {
  const root = await testDirectory(t)
  const incoming = join(root, 'incoming')
  const content = join(incoming, 'Content')
  const example = join(content, 'Example')
  const destination = join(root, 'handoff')
  await Promise.all([mkdir(example, { recursive: true }), mkdir(destination)])
  const textureRef = '/Game/Example/CookedColor'
  const source = [
    { path: 'EditorColor.uasset', content: sourceArtPackage(sourceArtPng(), { earlyTexture: true, compressed: true }) },
    ...cookedTexture({ name: 'CookedColor', format: 'PF_G8', width: 1, height: 1, pixels: Buffer.from([86]), external: true }),
    ...cookedMaterial({ name: 'MI_Panel', textures: [{ parameter: 'BaseColor', value: textureRef }],
      streaming: [{ path: textureRef }] }),
    ...cookedStaticMesh({ name: 'CookedModel', external: true }),
    ...cookedSoundWave({ name: 'CookedTone', streaming: true, format: 'OGG', payload: zenOgg }),
  ]
  await Promise.all(source.map(file => writeFile(join(example, file.path), file.content)))
  const executable = join(packaged, 'Asset Viewer.exe')
  const cli = join(packaged, 'resources', 'app.asar', 'scripts', 'asset-viewer.mjs')
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', ASSET_VIEWER_DATA_DIR: join(root, 'data'), ASSET_VIEWER_CUE4PARSE: '' }
  const query = async (...args) => JSON.parse((await run(executable, [cli, ...args, '--json'],
    { env, windowsHide: true, timeout: 75_000 })).stdout)
  const { id } = await query('connect', incoming)
  const profile = await query('project-save', '--set-json', JSON.stringify({ name: 'Mobile', engine: 'defold', platform: 'Mobile' }))
  await query('automation-set', id, '--set-json', JSON.stringify({ enabled: false, revision: 0,
    defoldDestination: destination, defoldProfileProject: profile.id, settings: {
      formats: ['unreal-content'], packageFolder: 'Content', exportFormats: 'glb', previews: false, duplicates: false,
    } }))
  const workflow = await query('automation-run', id)
  assert.equal(workflow.phase, 'complete', JSON.stringify(workflow.report))
  assert.deepEqual(workflow.report.defold.issues, [])
  const { jobs } = await query('automation-jobs', workflow.id)
  const imports = jobs.filter(job => job.type === 'package-import')
  assert.deepEqual(imports.map(job => [job.source, job.format]), [['Content', 'unreal-content']])
  const job = await query('jobs', imports[0].id)
  const scan = await query('jobs', job.result.scanJobId)
  assert.equal(job.status, 'completed', job.error)
  assert.equal(scan.status, 'completed', scan.error)
  assert.equal(job.result.report.unrealCooked.textures.converted, 1)
  assert.equal(job.result.report.unrealCooked.materials.converted, 1)
  assert.deepEqual(job.result.report.unrealCooked.audio, { converted: 1, skipped: 0, failed: 0 })
  assert.deepEqual(job.result.report.unrealCooked.meshes.derivatives, { fbx: 0, glb: 2 })
  const output = job.result.directory
  const manifest = JSON.parse(await readFile(join(output, 'manifest.json')))
  const [sourceArt] = manifest.assets.find(row => row.sourcePath === 'Example/EditorColor.uasset').exports
  assert.equal(sourceArt.channelOrder, 'bgra-to-rgba')
  assert.deepEqual(readPngRgb(await readFile(join(output, sourceArt.path))).rows, rgbaSourceRows)
  const [texture] = manifest.assets.find(row => row.sourcePath === 'Example/CookedColor.uasset').exports
  const [material] = manifest.assets.find(row => row.sourcePath === 'Example/MI_Panel.uasset').exports
  const model = manifest.assets.find(row => row.sourcePath === 'Example/CookedModel.uasset').exports
  const [audio] = manifest.assets.find(row => row.sourcePath === 'Example/CookedTone.uasset').exports
  assert.deepEqual(await readFile(join(output, audio.path)), zenOgg)
  const previews = model.filter(entry => entry.format === 'glb')
  assert.deepEqual(previews.map(entry => [entry.lod, entry.metrics.triangles]), [[0, 2], [1, 1]])
  for (const preview of previews) {
    assert.equal((await readFile(join(output, preview.path))).subarray(0, 4).toString(), 'glTF')
  }
  assert.equal((await readFile(join(output, texture.path))).subarray(1, 4).toString(), 'PNG')
  const description = JSON.parse(await readFile(join(output, material.path)))
  assert.equal(description.bindings[0].path, texture.path)
  const [delivery] = workflow.report.defold.projects[0].exports
  assert.ok(delivery)
  assert.equal(delivery.compatibility, env.ASSET_VIEWER_DEFOLD_BOB ? 'bob-build-pass' : 'bob-not-run')
  if (delivery.bob) assert.equal(delivery.bob.platform, 'arm64-android')
  const handoff = JSON.parse(await readFile(join(delivery.directory, 'asset-viewer-handoff.json'), 'utf8'))
  assert.equal(handoff.native.texturePreset, 'mobile')
  const nativeModel = handoff.native.objects.find(object => object.type === 'model')
  const entry = handoff.entries.find(entry => entry.source.id === nativeModel.sourceId)
  assert.equal(entry.source.path, previews[0].from)
  assert.ok(entry.files.some(path => path.endsWith('/' + texture.path)))
  assert.ok(!handoff.entries.some(entry => entry.source.path === texture.path))
  assert.ok((await readFile(join(delivery.directory, nativeModel.component), 'utf8')).includes('/' + texture.path + '"'))
  for (const file of source) assert.deepEqual(await readFile(join(example, file.path)), file.content)
})
