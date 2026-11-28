import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { glb } from './materials.mjs'
import { embedded } from './pbr-materials.mjs'
import { readTexture } from './png.mjs'

const asset = (report, name) => report.assets.find(row => row.name === name)
const loadJson = path => readFile(path, 'utf8').then(JSON.parse)
const pbr = material => material.pbrMetallicRoughness
const first = (model, info) => {
  const image = embedded(model, info)
  return [...image.rows.subarray(1, 1 + image.channels)]
}

export async function verifyHdrpDetail(root, source, query) {
  const original = await readFile(source)
  const inspected = await query('unity-bundle', source, '--inspect')
  const { material } = asset(inspected, 'HdrpDetailLinked')
  assert.deepEqual([material.profile, material.shaderName], ['hdrp-lit', 'HDRP/Lit'])
  assert.ok(material.keywords.includes('_DETAIL_MAP'))
  assert.deepEqual([material.numbers._DetailAlbedoScale, material.numbers._DetailNormalScale,
    material.numbers._DetailSmoothnessScale, material.numbers._LinkDetailsWithBase], [.75, .5, .5, 1])
  const standaloneSource = asset(inspected, 'HdrpDetailStandalone').material
  assert.deepEqual(standaloneSource.detailTransform, { scale: [.5, 2], offset: [.25, .125] })
  assert.deepEqual(standaloneSource.vectors._UVDetailsMappingMask, [0, 1, 0, 0])

  const result = await query('unity-bundle', source)
  assert.equal(result.status, 'completed')
  const manifest = await loadJson(join(result.output, 'manifest.json'))
  const mesh = asset(manifest, 'HdrpDetailMesh')
  assert.equal(mesh.materialPreview, 'partial')
  assert.deepEqual(mesh.materialIssues, ['detail-sampling-unsupported', 'detail-normal-basis-unsupported'])
  for (const channel of ['detailColor', 'detailNormal', 'detailRoughness']) assert.ok(mesh.materialChannels.includes(channel))
  const model = glb(await readFile(join(result.output, mesh.artifact.path)))
  const [linked, separate, standalone] = model.document.meshes[0].primitives.map(row => model.document.materials[row.material])
  assert.deepEqual([linked.name, separate.name, standalone.name], ['HdrpDetailLinked', 'HdrpDetailSeparateUv', 'HdrpDetailStandalone'])
  assert.deepEqual([linked.alphaMode, linked.alphaCutoff, pbr(linked).baseColorFactor], ['MASK', .375, [1, 1, 1, 1]])
  assert.deepEqual(first(model, pbr(linked).baseColorTexture), [108, 145, 201, 122])
  assert.deepEqual(first(model, linked.normalTexture), [156, 99, 248])
  assert.deepEqual(first(model, pbr(linked).metallicRoughnessTexture), [80, 69, 96])
  assert.deepEqual(pbr(linked).metallicRoughnessTexture, linked.occlusionTexture)
  const linkedTransform = { scale: [2, .5], offset: [.125, .25] }
  for (const info of [pbr(linked).baseColorTexture, pbr(linked).metallicRoughnessTexture, linked.normalTexture]) {
    assert.deepEqual(info.extensions.KHR_texture_transform, linkedTransform)
  }

  assert.deepEqual(first(model, pbr(separate).baseColorTexture), [70, 120, 190, 122])
  assert.deepEqual(first(model, separate.occlusionTexture), [80, 79, 96])
  assert.ok(separate.normalTexture)
  assert.deepEqual(first(model, pbr(standalone).baseColorTexture), [190, 202, 178, 255])
  assert.deepEqual(first(model, pbr(standalone).metallicRoughnessTexture), [255, 47, 255])
  assert.deepEqual([pbr(standalone).metallicFactor, pbr(standalone).roughnessFactor], [.25, 1])
  assert.equal(standalone.normalTexture, undefined)
  assert.equal(standalone.occlusionTexture, undefined)
  for (const info of [pbr(standalone).baseColorTexture, pbr(standalone).metallicRoughnessTexture]) {
    assert.equal(info.texCoord, 1)
    assert.deepEqual(info.extensions.KHR_texture_transform, { scale: [.5, 2], offset: [.25, -1.125] })
  }
  assert.deepEqual((await readTexture(manifest, result.output, 'HdrpPackedDetail')).pixel(0, 0), [224, 96, 192, 170])
  assert.deepEqual((await readTexture(manifest, result.output, 'HdrpDetailMask')).pixel(0, 0), [64, 96, 128, 192])

  const description = await loadJson(join(result.output, asset(manifest, 'HdrpDetailStandalone').artifact.path))
  const binding = description.textures.find(row => row.property === '_DetailMap')
  assert.deepEqual([binding.active, binding.texCoord, binding.target.colorSpace], [true, 1, 'linear'])
  assert.deepEqual(binding.roles.map(role => [role.role, role.channels]),
    [['detailColor', 'r'], ['detailNormal', 'ag'], ['detailRoughness', 'b']])
  const { job } = await query('package-import', source)
  const destination = join(root, 'export')
  await mkdir(destination)
  const args = ['package-export', job.id, destination, '--asset', String(manifest.assets.indexOf(mesh))]
  const plan = await query(...args)
  assert.deepEqual([plan.assets, plan.unresolved], [8, 0])
  const exported = await query(...args, '--plan-key', plan.key)
  assert.deepEqual(await readFile(join(exported.directory, mesh.artifact.path)), await readFile(join(result.output, mesh.artifact.path)))
  assert.equal((await query('unity-bundle', source)).reused, true)
  assert.deepEqual(await readFile(source), original)
}
