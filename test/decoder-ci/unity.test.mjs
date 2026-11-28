import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { locateBundleWorker, runBundleWorker } from '../../core/engines/unity/bundle/run.mjs'
import { bundleDecoderRevision, bundleResult } from '../../core/engines/unity/bundle/protocol.mjs'
import { locateUnrealDecoder } from '../../core/engines/unreal/decoder/run.mjs'
import { startServer, testDirectory } from '../server-fixture.mjs'
import { readTexture, sampleTexture } from '../unity-bundle/png.mjs'
import { verifySpecularBundle } from '../unity-bundle/specular.mjs'
import { verifyStandardDetail } from '../unity-bundle/standard-detail.mjs'
import { verifyUrpBundle } from '../unity-bundle/urp-lit.mjs'
import { verifySimpleLitBundle } from '../unity-bundle/simple-lit.mjs'
import { verifyHdrpBundle } from '../unity-bundle/hdrp-lit.mjs'
import { verifyHdrpDetail } from '../unity-bundle/hdrp-detail.mjs'
import { verifyUnlitBundle } from '../unity-bundle/unlit.mjs'
import { verifyUrpDetail } from '../unity-bundle/urp-detail.mjs'

const cli = fileURLToPath(new URL('../../scripts/asset-viewer.mjs', import.meta.url))
const fixture = name => new URL('../fixtures/decoder-ci/' + name, import.meta.url)
const execute = promisify(execFile)
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

function queryAt(data) {
  const env = { ...process.env, ASSET_VIEWER_DATA_DIR: data }
  return async (...args) => JSON.parse((await execute(process.execPath, [cli, ...args, '--json'], { env, windowsHide: true })).stdout)
}

test('Unity preserves Standard Specular maps, blend state and original material evidence', async t => {
  const root = await testDirectory(t)
  const source = join(root, 'specular.bundle')
  await copyFile(fixture('specular.bundle'), source)
  await verifySpecularBundle(root, source, queryAt(join(root, 'data')))
})

test('Unity bakes stock Standard detail color and whiteout normals and retains the original bindings', async t => {
  const root = await testDirectory(t)
  const source = join(root, 'standard-detail.bundle')
  await copyFile(fixture('standard-detail.bundle'), source)
  await verifyStandardDetail(root, source, queryAt(join(root, 'data')))
})

test('Unity restores URP Lit metallic, specular, cutout and alpha materials from an authored bundle', async t => {
  const root = await testDirectory(t)
  const source = join(root, 'urp-lit.bundle')
  await copyFile(fixture('urp-lit.bundle'), source)
  await verifyUrpBundle(root, source, queryAt(join(root, 'data')))
})

test('Unity bakes native URP Lit detail color, masks and normals into GLB', async t => {
  const root = await testDirectory(t)
  const source = join(root, 'urp-detail.bundle')
  await copyFile(fixture('urp-detail.bundle'), source)
  await verifyUrpDetail(root, source, queryAt(join(root, 'data')))
})

test('Unity maps native URP Simple Lit highlights, both alpha sources and disabled highlights', async t => {
  const root = await testDirectory(t)
  const source = join(root, 'urp-simple-lit.bundle')
  await copyFile(fixture('urp-simple-lit.bundle'), source)
  await verifySimpleLitBundle(root, source, queryAt(join(root, 'data')))
})

test('Unity reconstructs a native HDRP Lit mask, UV sets and surface modes', async t => {
  const root = await testDirectory(t)
  const source = join(root, 'hdrp-lit.bundle')
  await copyFile(fixture('hdrp-lit.bundle'), source)
  await verifyHdrpBundle(root, source, queryAt(join(root, 'data')))
})

test('Unity bakes an HDRP detail map and retains independent sampling evidence', async t => {
  const root = await testDirectory(t)
  const source = join(root, 'hdrp-detail.bundle')
  await copyFile(fixture('hdrp-detail.bundle'), source)
  await verifyHdrpDetail(root, source, queryAt(join(root, 'data')))
})

for (const family of ['Urp', 'Hdrp', 'Builtin']) {
  test('Unity restores stock ' + family + ' Unlit materials as unlit GLB', async t => {
    const root = await testDirectory(t)
    const filename = family.toLowerCase() + '-unlit.bundle'
    const source = join(root, filename)
    await copyFile(fixture(filename), source)
    await verifyUnlitBundle(root, source, queryAt(join(root, 'data')), family)
  })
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

test('Unity decodes native 4K RGBA32 and 8K BC1 at original resolution within the staged output budget', async t => {
  const root = await testDirectory(t)
  const source = join(root, 'large-textures.bundle')
  await copyFile(fixture('large-textures.bundle'), source)
  const original = await readFile(source)
  const query = queryAt(join(root, 'data'))
  const inspection = await query('unity-bundle', source, '--inspect')
  for (const [name, size] of [['Rgba4K', 4096], ['Bc1_8K', 8192]]) {
    const { width, height, status, textureStorage } = inspection.assets.find(asset => asset.name === name)
    assert.deepEqual([width, height, status, textureStorage], [size, size, 'available', 'bundle-member'])
  }
  const result = await query('unity-bundle', source)
  assert.equal(result.converted, 2)
  const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
  const rgba = await sampleTexture(manifest, result.output, 'Rgba4K', [[0, 0], [4095, 0], [0, 4095], [4095, 4095]])
  assert.deepEqual(rgba.pixels, [[0, 255, 0, 170], [0, 0, 0, 170], [255, 255, 0, 85], [255, 0, 0, 85]])
  assert.deepEqual([rgba.entry.textureEncoding, rgba.entry.textureColorSpace], ['rgba32', 'linear'])
  assert.ok(rgba.chunkCount > 1)
  const bc1 = await sampleTexture(manifest, result.output, 'Bc1_8K', [[0, 0], [8191, 0], [0, 8191], [8191, 8191]])
  assert.deepEqual(bc1.pixels, [[0, 255, 0, 255], [0, 0, 0, 255], [255, 255, 0, 255], [255, 0, 0, 255]])
  assert.deepEqual([bc1.entry.textureEncoding, bc1.entry.textureColorSpace], ['dxt1', 'srgb'])
  const indexed = await query('search', 'Bc1_8K', '--library', result.library.id)
  assert.deepEqual(indexed.assets.map(asset => asset.ext), ['png'])
  assert.deepEqual(bc1.entry.previewDimensions, { width: 1024, height: 1024 })
  assert.equal((await query('unity-bundle', source)).reused, true)
  assert.deepEqual(await readFile(source), original)

  const { job } = await query('package-import', source)
  assert.equal(job.status, 'completed')
  const destination = join(root, 'export')
  await mkdir(destination)
  const args = ['package-export', job.id, destination, '--asset', String(manifest.assets.indexOf(bc1.entry))]
  const { key } = await query(...args)
  const exported = await query(...args, '--plan-key', key)
  const copied = await readFile(join(exported.directory, bc1.entry.artifact.path))
  assert.equal(sha256(copied), bc1.entry.artifact.sha256)
  assert.equal(sha256(await readFile(join(exported.directory, bc1.entry.preview))), bc1.entry.previewHash)

  const server = await startServer(root)
  try {
    const opened = await server.post('/api/index/assets/' + indexed.assets[0].id + '/open', {})
    assert.equal(opened.status, 200)
    const { folder, fileId } = await opened.json()
    const file = folder.resources.find(resource => resource.id === fileId)
    assert.deepEqual(file.previewDimensions, { width: 1024, height: 1024 })
    assert.equal(folder.resources.filter(resource => resource.kind === 'image').length, 2)
    const preview = await server.request(file.preview)
    assert.equal(preview.headers.get('content-type'), 'image/png')
    const png = Buffer.from(await preview.arrayBuffer())
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1024, 1024])
    assert.equal(sha256(png), bc1.entry.previewHash)
    const response = await server.request(file.url, { headers: { Range: 'bytes=0-32' } })
    const prefix = Buffer.from(await response.arrayBuffer())
    assert.equal(response.status, 206)
    assert.deepEqual([prefix.readUInt32BE(16), prefix.readUInt32BE(20)], [8192, 8192])
    assert.equal((await server.request(file.preview.replace(fileId, '0'.repeat(24)))).status, 404)
    await writeFile(join(result.output, bc1.entry.preview), 'changed')
    assert.equal((await server.request(file.preview)).status, 404)
  } finally { await server.close() }

  const workspace = join(root, 'constrained')
  await mkdir(join(workspace, 'output'), { recursive: true })
  await copyFile(source, join(workspace, 'input.bundle'))
  await writeFile(join(workspace, 'request.json'), JSON.stringify({ protocol: 1, inspectOnly: false, outputLimit: 128 * 1024 ** 2 }))
  const reply = await runBundleWorker(await locateBundleWorker(), workspace)
  const small = reply.assets.find(asset => asset.name === 'Rgba4K')
  const large = reply.assets.find(asset => asset.name === 'Bc1_8K')
  assert.equal(small.status, 'decoded')
  assert.deepEqual([large.status, large.issue, large.output], ['unsupported', 'unity-bundle-output-limit', null])
  const staged = small.output + '.rgba'
  assert.deepEqual(await readdir(join(workspace, 'output')), [staged])
  assert.equal((await stat(join(workspace, 'output', staged))).size, 64 * 1024 ** 2)
})

test('Unity crops a native BC3 atlas across block boundaries while charging only the sprite output', async t => {
  const root = await testDirectory(t)
  const source = join(root, 'large-atlas.bundle')
  await copyFile(fixture('large-atlas.bundle'), source)
  const original = await readFile(source)
  const query = queryAt(join(root, 'data'))
  const report = await query('unity-bundle', source, '--inspect')
  const sheet = report.assets.find(asset => asset.classId === 28)
  const sprite = report.assets.find(asset => asset.name === 'SmallBadge')
  assert.deepEqual([sheet.width, sheet.height, sheet.textureEncoding], [8192, 256, 'dxt5'])
  assert.ok(sprite.sprite.x > 4096 && sprite.sprite.x % 4 !== 0)
  const result = await query('unity-bundle', source)
  assert.equal(result.converted, 3)
  const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
  const atlas = await readTexture(manifest, result.output, sheet.name)
  const badge = await readTexture(manifest, result.output, 'SmallBadge')
  const wide = await readTexture(manifest, result.output, 'WideStrip')
  assert.deepEqual([wide.entry.width, wide.entry.height, wide.entry.previewDimensions], [5003, 129, { width: 1024, height: 26 }])
  const { x, y } = sprite.sprite
  for (let row = 0; row < 13; row++) {
    for (let column = 0; column < 19; column++) {
      assert.deepEqual(badge.pixel(column, row), atlas.pixel(x + column, sheet.height - y - 13 + row))
    }
  }
  assert.deepEqual([badge.pixel(3, 2), badge.pixel(15, 2), badge.pixel(3, 10), badge.pixel(15, 10)],
    [[255, 255, 255, 204], [0, 255, 255, 204], [255, 0, 255, 51], [0, 0, 255, 51]])
  const { x: left, y: bottom } = wide.entry.sprite
  for (const [column, row] of [[0, 0], [2501, 52], [5002, 128]]) {
    assert.deepEqual(wide.pixel(column, row), atlas.pixel(left + column, sheet.height - bottom - 129 + row))
  }

  const workspace = join(root, 'only-sprite')
  await mkdir(join(workspace, 'output'), { recursive: true })
  await copyFile(source, join(workspace, 'input.bundle'))
  const outputLimit = 19 * 13 * 4
  await writeFile(join(workspace, 'request.json'), JSON.stringify({ protocol: 1, inspectOnly: false, outputLimit }))
  const reply = await runBundleWorker(await locateBundleWorker(), workspace)
  const limited = bundleResult(reply, false, false, 0, outputLimit)
  assert.equal(limited?.status, 'completed')
  const saved = limited.assets.find(asset => asset.name === 'SmallBadge')
  assert.equal(saved.status, 'decoded')
  for (const name of [sheet.name, 'WideStrip']) {
    assert.equal(limited.assets.find(asset => asset.name === name).issue, 'unity-bundle-output-limit')
  }
  assert.deepEqual(await readdir(join(workspace, 'output')), [saved.file])
  const raw = await readFile(join(workspace, 'output', saved.file))
  assert.equal(raw.length, outputLimit)
  for (let row = 0; row < 13; row++) {
    for (let column = 0; column < 19; column++) {
      const at = (row * 19 + column) * 4
      assert.deepEqual([...raw.subarray(at, at + 4)], badge.pixel(column, 12 - row))
    }
  }
  const { job } = await query('package-import', source)
  const destination = join(root, 'export')
  await mkdir(destination)
  const options = ['package-export', job.id, destination, '--asset', String(manifest.assets.indexOf(wide.entry))]
  const plan = await query(...options)
  assert.deepEqual([plan.assets, plan.unresolved], [2, 0])
  const exported = await query(...options, '--plan-key', plan.key)
  const { assets } = JSON.parse(await readFile(join(exported.directory, 'manifest.json'), 'utf8'))
  assert.deepEqual(assets.map(asset => asset.name), ['WideStrip', sheet.name])
  const copied = await readFile(join(exported.directory, wide.entry.artifact.path))
  assert.equal(sha256(copied), wide.entry.artifact.sha256)
  assert.equal((await query('unity-bundle', source)).reused, true)
  assert.deepEqual(await readFile(source), original)
})
