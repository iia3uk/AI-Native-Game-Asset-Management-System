import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { glb } from './materials.mjs'
import { embedded } from './pbr-materials.mjs'
import { readTexture } from './png.mjs'

const asset = (report, name) => report.assets.find(row => row.name === name)
const loadJson = path => readFile(path, 'utf8').then(JSON.parse)
const color = (model, material) => embedded(model, material.pbrMetallicRoughness.baseColorTexture)

function sample(image, x = 0, y = 0) {
  const offset = y * image.rowBytes + 1 + x * image.channels
  return [...image.rows.subarray(offset, offset + image.channels)]
}

export async function verifyUrpDetail(root, source, query) {
  const original = await readFile(source)
  const inspected = await query('unity-bundle', source, '--inspect')
  const scaledSource = asset(inspected, 'UrpDetailScaled').material
  assert.deepEqual([scaledSource.profile, scaledSource.shaderName], ['urp-lit', 'Universal Render Pipeline/Lit'])
  assert.ok(scaledSource.keywords.includes('_DETAIL_SCALED'))
  assert.deepEqual([scaledSource.numbers._DetailAlbedoMapScale, scaledSource.numbers._DetailNormalMapScale], [.5, .75])
  const normalSource = asset(inspected, 'UrpDetailNormalOnly').material
  assert.deepEqual(normalSource.textures.map(row => row.property), ['_DetailNormalMap'])
  assert.deepEqual(normalSource.detailTransform, { scale: [2, .5], offset: [.125, .25] })

  const result = await query('unity-bundle', source)
  assert.equal(result.status, 'completed')
  const manifest = await loadJson(join(result.output, 'manifest.json'))
  const mesh = asset(manifest, 'UrpDetailMesh')
  assert.equal(mesh.materialPreview, 'partial')
  assert.deepEqual(mesh.materialIssues, ['detail-sampling-unsupported', 'detail-filtering-approximation'])
  assert.deepEqual(mesh.materialChannels, ['baseColor', 'detailColor', 'normal', 'detailNormal'])
  const model = glb(await readFile(join(result.output, mesh.artifact.path)))
  const materials = Object.fromEntries(model.document.materials.map(material => [material.name, material]))
  const scaled = materials.UrpDetailScaled
  assert.deepEqual([scaled.alphaMode, scaled.alphaCutoff, scaled.pbrMetallicRoughness.baseColorFactor[3]], ['MASK', .4375, .75])
  assert.deepEqual(sample(color(model, scaled)), [106, 141, 210, 160])
  assert.deepEqual(sample(embedded(model, scaled.normalTexture)), [172, 95, 242])
  assert.deepEqual((await readTexture(manifest, result.output, 'UrpDetailNormal')).pixel(0, 0), [255, 92, 0, 183])
  assert.deepEqual((await readTexture(manifest, result.output, 'UrpDetailCoverage')).pixel(0, 0), [23, 255, 16, 128])
  assert.deepEqual((await readTexture(manifest, result.output, 'UrpDetailColor')).pixel(0, 0), [192, 64, 128, 16])

  const tiled = color(model, materials.UrpDetailTiled)
  assert.deepEqual([tiled.width, tiled.height], [8, 4])
  assert.deepEqual(Array.from({ length: 8 }, (_, x) => sample(tiled, x)[0]), [72, 121, 121, 72, 72, 121, 121, 72])
  assert.deepEqual(sample(color(model, materials.UrpDetailNonPeriodic)), [100, 150, 210, 160])
  const normalOnly = materials.UrpDetailNormalOnly
  assert.equal(normalOnly.pbrMetallicRoughness.baseColorTexture, undefined)
  assert.deepEqual(normalOnly.normalTexture.extensions.KHR_texture_transform, { scale: [2, .5], offset: [.125, .25] })
  assert.deepEqual(sample(embedded(model, normalOnly.normalTexture)), [183, 163, 237])
  assert.deepEqual(sample(color(model, materials.UrpDetailLinear)), [96, 137, 95, 160])

  const binding = await loadJson(join(result.output, asset(manifest, 'UrpDetailScaled').artifact.path))
  const mask = binding.textures.find(row => row.property === '_DetailMask')
  assert.equal(mask.active, true)
  assert.equal(mask.texCoord, 0)
  assert.equal(mask.roles[0].channels, 'a')
  assert.deepEqual(mask.target.sampler, { filter: 0, wrapU: 1, wrapV: 2, anisotropy: 1, mipmaps: false })
  const { job } = await query('package-import', source)
  const destination = join(root, 'export')
  await mkdir(destination)
  const args = ['package-export', job.id, destination, '--asset', String(manifest.assets.indexOf(mesh))]
  const plan = await query(...args)
  assert.deepEqual([plan.assets, plan.unresolved], [15, 0])
  const exported = await query(...args, '--plan-key', plan.key)
  assert.deepEqual(await readFile(join(exported.directory, mesh.artifact.path)), await readFile(join(result.output, mesh.artifact.path)))
  assert.equal((await query('unity-bundle', source)).reused, true)
  assert.deepEqual(await readFile(source), original)
}
