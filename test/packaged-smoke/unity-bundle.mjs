import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFile, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { testDirectory } from '../server-fixture.mjs'
import { readTexture } from '../unity-bundle/png.mjs'
import { glb } from '../unity-bundle/materials.mjs'

const execute = promisify(execFile)
const release = resolve(process.env.ASSET_VIEWER_TEST_PACKAGED_DIR || 'release/win-unpacked')
const executable = join(release, 'Asset Viewer.exe')
const cli = join(release, 'resources', 'app.asar', 'scripts', 'asset-viewer.mjs')

async function packagedUnity(t, filename) {
  const root = await testDirectory(t)
  const bundle = join(root, filename)
  await copyFile(new URL('../fixtures/decoder-ci/' + filename, import.meta.url), bundle)
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', ASSET_VIEWER_UNITY_BUNDLE: '', ASSET_VIEWER_DATA_DIR: join(root, 'data') }
  const query = async (...args) => JSON.parse((await execute(executable, [cli, ...args, '--json'], { env, windowsHide: true })).stdout)
  return { query, bundle }
}

test('the packaged Windows application uses its bundled Unity decoder to index a native bundle', { timeout: 30_000 }, async t => {
  const { query, bundle } = await packagedUnity(t, 'geometry.bundle')
  const before = await readFile(bundle)
  const result = await query('unity-bundle', bundle)
  assert.deepEqual([result.status, result.converted, result.skipped], ['completed', 9, 1])
  const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
  const { pixel } = await readTexture(manifest, result.output, 'Albedo')
  assert.deepEqual(pixel(1, 3), [32, 0, 96, 255])
  const indexed = await query('search', 'Triangle', '--library', result.library.id)
  assert.deepEqual(indexed.assets.map(asset => asset.ext), ['glb'])
  assert.equal((await query('unity-bundle', bundle)).reused, true)
  assert.deepEqual(await readFile(bundle), before)
})

test('the packaged Unity decoder extracts a BC3 sprite from a wide atlas', { timeout: 30_000 }, async t => {
  const { query, bundle } = await packagedUnity(t, 'large-atlas.bundle')
  const result = await query('unity-bundle', bundle)
  assert.deepEqual([result.status, result.converted], ['completed', 3])
  const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
  const badge = await readTexture(manifest, result.output, 'SmallBadge')
  assert.deepEqual(badge.pixel(3, 10), [255, 0, 255, 51])
  const strip = manifest.assets.find(asset => asset.name === 'WideStrip')
  assert.deepEqual([strip.width, strip.height, strip.previewDimensions], [5003, 129, { width: 1024, height: 26 }])
})

test('the packaged Unity decoder publishes Standard Specular and Fade materials', { timeout: 30_000 }, async t => {
  const { query, bundle } = await packagedUnity(t, 'specular.bundle')
  const result = await query('unity-bundle', bundle)
  assert.equal(result.status, 'completed')
  const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
  const mesh = manifest.assets.find(asset => asset.name === 'SpecularMesh')
  const { document } = glb(await readFile(join(result.output, mesh.artifact.path)))
  const [mapped, faded] = document.materials
  assert.ok(mapped.extensions.KHR_materials_specular.specularColorTexture)
  assert.deepEqual([faded.alphaMode, faded.pbrMetallicRoughness.baseColorFactor[3]], ['BLEND', .75])
})

test('the packaged Unity decoder publishes URP Lit cutout and reflection maps', { timeout: 30_000 }, async t => {
  const { query, bundle } = await packagedUnity(t, 'urp-lit.bundle')
  const result = await query('unity-bundle', bundle)
  assert.equal(result.status, 'completed')
  const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
  const mesh = manifest.assets.find(asset => asset.name === 'UrpLitMesh')
  const { document } = glb(await readFile(join(result.output, mesh.artifact.path)))
  const [cutout, specular] = document.materials
  assert.deepEqual([cutout.alphaMode, cutout.alphaCutoff, cutout.doubleSided], ['MASK', .4375, true])
  assert.ok(specular.extensions.KHR_materials_specular.specularColorTexture)
})

test('the packaged Unity decoder publishes Simple Lit and its lighting approximation', { timeout: 30_000 }, async t => {
  const { query, bundle } = await packagedUnity(t, 'urp-simple-lit.bundle')
  const result = await query('unity-bundle', bundle)
  assert.equal(result.status, 'completed')
  const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
  const mesh = manifest.assets.find(asset => asset.name === 'SimpleLitMesh')
  assert.deepEqual(mesh.materialIssues, ['simple-lit-lighting-approximation'])
  const { document } = glb(await readFile(join(result.output, mesh.artifact.path)))
  assert.equal(document.materials[0].alphaCutoff, .375)
  assert.equal(document.materials[2].extensions.KHR_materials_specular.specularFactor, 0)
})

test('the packaged Unity decoder publishes HDRP Lit and its secondary UV bindings', { timeout: 30_000 }, async t => {
  const { query, bundle } = await packagedUnity(t, 'hdrp-lit.bundle')
  const result = await query('unity-bundle', bundle)
  assert.equal(result.status, 'completed')
  const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
  const mesh = manifest.assets.find(asset => asset.name === 'HdrpLitMesh')
  const { document } = glb(await readFile(join(result.output, mesh.artifact.path)))
  assert.equal(document.materials[0].alphaCutoff, .375)
  assert.equal(document.materials[0].emissiveTexture.texCoord, 1)
  assert.equal(document.materials[1].occlusionTexture.texCoord, 1)
  assert.equal(document.materials[2].alphaMode, 'BLEND')
})

for (const family of ['Urp', 'Hdrp', 'Builtin']) {
  test('the packaged Unity decoder exports ' + family + ' Unlit', { timeout: 30_000 }, async t => {
    const { query, bundle } = await packagedUnity(t, family.toLowerCase() + '-unlit.bundle')
    const result = await query('unity-bundle', bundle)
    assert.equal(result.status, 'completed')
    const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
    const mesh = manifest.assets.find(asset => asset.name === family + 'UnlitMesh')
    const { document } = glb(await readFile(join(result.output, mesh.artifact.path)))
    assert.ok(document.extensionsUsed.includes('KHR_materials_unlit'))
    for (const [name, mode] of [['Cutout', 'MASK'], ['Alpha', 'BLEND']]) {
      assert.equal(document.materials.find(material => material.name === family + 'Unlit' + name).alphaMode, mode)
    }
  })
}

test('the packaged Unity decoder bakes URP Lit detail color and normals', { timeout: 30_000 }, async t => {
  const { query, bundle } = await packagedUnity(t, 'urp-detail.bundle')
  const result = await query('unity-bundle', bundle)
  assert.equal(result.status, 'completed')
  const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
  const mesh = manifest.assets.find(asset => asset.name === 'UrpDetailMesh')
  assert.ok(mesh.materialChannels.includes('detailColor'))
  assert.ok(mesh.materialChannels.includes('detailNormal'))
  const { document } = glb(await readFile(join(result.output, mesh.artifact.path)))
  assert.equal(document.materials.find(material => material.name === 'UrpDetailScaled').alphaCutoff, .4375)
})

test('the packaged Unity decoder keeps HDRP detail roughness on its authored UV channel', { timeout: 30_000 }, async t => {
  const { query, bundle } = await packagedUnity(t, 'hdrp-detail.bundle')
  const result = await query('unity-bundle', bundle)
  assert.equal(result.status, 'completed')
  const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
  const mesh = manifest.assets.find(asset => asset.name === 'HdrpDetailMesh')
  assert.ok(mesh.materialChannels.includes('detailRoughness'))
  const { document } = glb(await readFile(join(result.output, mesh.artifact.path)))
  const standalone = document.materials.find(material => material.name === 'HdrpDetailStandalone')
  assert.equal(standalone.pbrMetallicRoughness.metallicRoughnessTexture.texCoord, 1)
})

test('the packaged Unity decoder bakes Standard detail color and normals', { timeout: 30_000 }, async t => {
  const { query, bundle } = await packagedUnity(t, 'standard-detail.bundle')
  const result = await query('unity-bundle', bundle)
  assert.equal(result.status, 'completed')
  const manifest = JSON.parse(await readFile(join(result.output, 'manifest.json'), 'utf8'))
  const mesh = manifest.assets.find(asset => asset.name === 'StandardDetailMesh')
  assert.ok(mesh.materialChannels.includes('detailColor'))
  assert.ok(mesh.materialChannels.includes('detailNormal'))
  const { document } = glb(await readFile(join(result.output, mesh.artifact.path)))
  const standalone = document.materials.find(material => material.name === 'StandardDetailStandalone')
  assert.equal(standalone.pbrMetallicRoughness.baseColorTexture.texCoord, 1)
})
