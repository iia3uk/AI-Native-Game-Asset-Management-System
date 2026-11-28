import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { locateBundleWorker, runBundleWorker } from '../../core/engines/unity/bundle/run.mjs'
import { bundleDecoderRevision } from '../../core/engines/unity/bundle/protocol.mjs'
import { locateUnrealDecoder } from '../../core/engines/unreal/decoder/run.mjs'
import { testDirectory } from '../server-fixture.mjs'
import { readTexture } from '../unity-bundle/png.mjs'

const cli = fileURLToPath(new URL('../../scripts/asset-viewer.mjs', import.meta.url))
const fixture = name => new URL('../fixtures/decoder-ci/' + name, import.meta.url)
const execute = promisify(execFile)
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

function queryAt(data) {
  const env = { ...process.env, ASSET_VIEWER_DATA_DIR: data }
  return async (...args) => JSON.parse((await execute(process.execPath, [cli, ...args, '--json'], { env, windowsHide: true })).stdout)
}

test('both decoder workers are built and the Unity worker rejects an invalid request with its protocol version', async t => {
  const [unity, unreal] = await Promise.all([locateBundleWorker(), locateUnrealDecoder()])
  assert.ok(unity, 'Build the Unity worker before running decoder integration tests')
  assert.ok(unreal, 'Build the Unreal worker before running decoder integration tests')
  const root = await testDirectory(t)
  await writeFile(join(root, 'request.json'), '{"protocol":0,"inspectOnly":true,"outputLimit":0}')
  const response = await runBundleWorker(unity, root)
  assert.equal(response.protocol, 1)
  assert.equal(response.status, 'failed')
  assert.match(response.issue, /^unity-bundle-request/)
})

test('the independent Unity worker converts native geometry and PNG, indexes output and verifies its cache', async t => {
  const root = await testDirectory(t)
  const source = join(root, 'geometry.bundle')
  await copyFile(fixture('geometry.bundle'), source)
  const query = queryAt(join(root, 'data'))
  const original = await readFile(source)
  const inspection = await query('unity-bundle', source, '--inspect')
  assert.equal(inspection.unityVersion, '6000.3.10f1')
  assert.equal(inspection.decoderRevision, bundleDecoderRevision)
  assert.equal(inspection.assets.some(asset => asset.classId === 43 && asset.status === 'unsupported'), true)
  const first = await query('unity-bundle', source)
  assert.deepEqual([first.converted, first.skipped], [9, 1])
  const manifest = JSON.parse(await readFile(join(first.output, 'manifest.json'), 'utf8'))
  assert.equal(manifest.source.sha256, sha256(original))
  const albedo = await readTexture(manifest, first.output, 'Albedo')
  assert.deepEqual([albedo.pixel(0, 0), albedo.pixel(1, 3)], [[0, 96, 96, 255], [32, 0, 96, 255]])
  const mesh = manifest.assets.find(asset => asset.name === 'Triangle')
  const glb = await readFile(join(first.output, mesh.artifact.path))
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(glb).buffer, '')
  const faces = []
  scene.traverse(node => { if (node.isMesh) faces.push(...node.geometry.index.array) })
  assert.deepEqual(faces, [0, 2, 1, 3, 5, 4])
  const model = await query('search', 'Triangle', '--library', first.library.id)
  assert.deepEqual(model.assets.map(asset => asset.ext), ['glb'])
  const repeated = await query('unity-bundle', source)
  assert.deepEqual([repeated.reused, repeated.output], [true, first.output])
  assert.deepEqual(await readFile(source), original)
})

test('the independent Unity worker exports native PCM as byte-identical WAV and rejects damaged input', async t => {
  const root = await testDirectory(t)
  const source = join(root, 'audio.bundle')
  await copyFile(fixture('audio.bundle'), source)
  const original = await readFile(source)
  const query = queryAt(join(root, 'data'))
  const result = await query('unity-bundle', source)
  const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
  assert.equal(manifest.assets.find(asset => asset.name === 'StereoVorbis').issue, 'unity-bundle-audio-codec')
  const expected = new Map([
    ['MonoPcm', '18ec985ea9ac99f78dff3749489aff5ff9f14f44c8d591c38e14e33a2ba079c0'],
    ['StereoPcm', '093b8a1cb0c2365a63a6bd527f2e4a47a2961e42ebd52ced4786fdb2efd39c2b'],
  ])
  for (const [name, hash] of expected) {
    const row = manifest.assets.find(asset => asset.name === name)
    const wav = await readFile(join(result.output, row.artifact.path))
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE')
    assert.equal(sha256(wav), hash)
    const indexed = await query('search', name, '--library', result.library.id)
    assert.deepEqual(indexed.assets.map(asset => asset.ext), ['wav'])
  }
  assert.equal((await query('unity-bundle', source)).reused, true)

  const workspace = join(root, 'damaged')
  const output = join(workspace, 'output')
  await mkdir(output, { recursive: true })
  await writeFile(join(workspace, 'input.bundle'), original.subarray(0, 48))
  await writeFile(join(workspace, 'request.json'), '{"protocol":1,"inspectOnly":false,"outputLimit":2097152}')
  const reply = await runBundleWorker(await locateBundleWorker(), workspace)
  assert.equal(reply.protocol, 1)
  assert.equal(reply.status, 'failed')
  assert.match(reply.issue, /^unity-bundle-/)
  assert.deepEqual(await readdir(output), [])
})
