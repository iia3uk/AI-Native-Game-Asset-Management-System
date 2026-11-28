import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { glb } from './materials.mjs'
import { embedded } from './pbr-materials.mjs'
import { readTexture } from './png.mjs'

const asset = (report, name) => report.assets.find(row => row.name === name)
const loadJson = path => readFile(path, 'utf8').then(JSON.parse)
const color = material => material.pbrMetallicRoughness.baseColorTexture
const transform = info => info.extensions.KHR_texture_transform

function firstPixel(model, info) {
  const image = embedded(model, info)
  return [...image.rows.subarray(1, 1 + image.channels)]
}

export async function verifyStandardDetail(root, source, query) {
  const original = await readFile(source)
  const inspected = await query('unity-bundle', source, '--inspect')
  assert.equal(inspected.unityVersion, '6000.3.10f1')
  const layeredSource = asset(inspected, 'StandardDetailLayered').material
  const standaloneSource = asset(inspected, 'StandardDetailStandalone').material
  const normalOnlySource = asset(inspected, 'StandardDetailNormalOnly').material
  assert.deepEqual([layeredSource.shaderName, standaloneSource.shaderName], ['Standard', 'Standard (Specular setup)'])
  assert.deepEqual([layeredSource.numbers._UVSec, standaloneSource.numbers._UVSec], [0, 1])
  assert.deepEqual([layeredSource.numbers._BumpScale, layeredSource.numbers._DetailNormalMapScale], [1.25, .75])
  assert.ok(layeredSource.keywords.includes('_DETAIL_MULX2'))
  assert.deepEqual(normalOnlySource.detailTransform, { scale: [3, .5], offset: [0, .25] })

  const result = await query('unity-bundle', source)
  assert.equal(result.status, 'completed')
  const manifest = await loadJson(join(result.output, 'manifest.json'))
  const mesh = asset(manifest, 'StandardDetailMesh')
  assert.deepEqual(mesh.materialIssues, [
    'detail-color-space-assumed-linear', 'detail-sampling-unsupported', 'detail-normal-basis-unsupported',
  ])
  assert.deepEqual(mesh.materialChannels, ['baseColor', 'detailColor', 'normal', 'detailNormal'])
  const bytes = await readFile(join(result.output, mesh.artifact.path))
  const model = glb(bytes)
  const primitives = model.document.meshes[0].primitives
  const [layered, standalone, mismatch, normalOnly, inactive] = primitives.map(row => model.document.materials[row.material])
  assert.deepEqual([layered.alphaMode, layered.alphaCutoff, layered.pbrMetallicRoughness.baseColorFactor], ['MASK', .4375, [1, 1, 1, .75]])
  // Standard uses its linear color multiplier and scaled whiteout normals before applying alpha coverage.
  assert.deepEqual(firstPixel(model, color(layered)), [114, 132, 210, 160])
  assert.deepEqual(firstPixel(model, layered.normalTexture), [178, 80, 235])
  assert.deepEqual(transform(color(layered)), { scale: [2, .5], offset: [.25, .375] })
  assert.deepEqual(transform(layered.normalTexture), transform(color(layered)))
  assert.equal(color(standalone).texCoord, 1)
  assert.ok(primitives[1].attributes.TEXCOORD_1 >= 0)
  assert.deepEqual(firstPixel(model, color(standalone)), [81, 44, 63, 255])
  assert.deepEqual(transform(color(standalone)), { scale: [2, .5], offset: [.125, .25] })
  assert.ok(standalone.extensions.KHR_materials_specular)
  assert.deepEqual(firstPixel(model, color(mismatch)), [100, 150, 210, 160])
  assert.deepEqual(firstPixel(model, mismatch.normalTexture), [156, 68, 237])
  assert.deepEqual(color(inactive), color(mismatch))
  assert.deepEqual(inactive.normalTexture, mismatch.normalTexture)
  assert.equal(color(normalOnly), undefined)
  assert.deepEqual(firstPixel(model, normalOnly.normalTexture), [183, 163, 237])
  assert.deepEqual(transform(normalOnly.normalTexture), { scale: [3, .5], offset: [0, .25] })

  const description = async name => loadJson(join(result.output, asset(manifest, name).artifact.path))
  const layeredBindings = (await description(layered.name)).textures
  const mask = layeredBindings.find(row => row.property === '_DetailMask')
  assert.deepEqual([mask.active, mask.texCoord, mask.scale, mask.roles[0].channels], [true, 0, [7, 3], 'a'])
  const inactiveBindings = (await description(inactive.name)).textures
  assert.ok(inactiveBindings.filter(row => row.property.startsWith('_Detail')).every(row => row.active === false))
  const secondary = (await description(standalone.name)).textures[0]
  assert.deepEqual([secondary.property, secondary.active, secondary.texCoord, secondary.target.colorSpace],
    ['_DetailAlbedoMap', true, 1, 'srgb'])
  assert.deepEqual((await readTexture(manifest, result.output, 'StandardDetailColor')).pixel(0, 0), [160, 93, 128, 27])
  assert.deepEqual((await readTexture(manifest, result.output, 'StandardDetailAlpha')).pixel(0, 0), [255, 17, 8, 128])

  const { job } = await query('package-import', source)
  const { assets: [indexed] } = await query('search', 'Mesh-StandardDetailMesh', '--library', job.result.library.id)
  const related = await query('related', indexed.id)
  assert.deepEqual(related.origin, { jobId: job.id, asset: manifest.assets.indexOf(mesh) })
  const material = related.members.find(item => item.role === 'material' && item.name.includes('StandardDetailLayered'))
  assert.equal(material.status, 'document')
  const details = await query('related', indexed.id, '--document', material.document)
  assert.equal(details.data.shaderName, 'Standard')
  const colorPart = related.members.find(item => item.role === 'texture' && item.name.includes('StandardDetailColor') && item.assetId)
  assert.ok(colorPart)
  assert.ok(related.edges.some(edge => edge.from === indexed.path && edge.to === material.path && edge.evidence === 'package-link'))
  assert.ok(related.edges.some(edge => edge.from === material.path && edge.to === colorPart.path && edge.evidence === 'package-link'))
  const destination = join(root, 'export')
  await mkdir(destination)
  const args = ['package-export', job.id, destination, '--asset', String(manifest.assets.indexOf(mesh))]
  const plan = await query(...args)
  assert.deepEqual([plan.assets, plan.unresolved], [11, 0])
  const exported = await query(...args, '--plan-key', plan.key)
  assert.deepEqual(await readFile(join(exported.directory, mesh.artifact.path)), bytes)
  for (const name of ['StandardDetailColor', 'StandardDetailAlpha', 'StandardDetailNormal']) {
    const { path } = asset(manifest, name).artifact
    assert.deepEqual(await readFile(join(exported.directory, path)), await readFile(join(result.output, path)))
  }
  assert.deepEqual([(await query('unity-bundle', source)).reused, await readFile(source)], [true, original])
}
