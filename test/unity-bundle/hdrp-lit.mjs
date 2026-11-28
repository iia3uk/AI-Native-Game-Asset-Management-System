import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { glb } from './materials.mjs'
import { embedded } from './pbr-materials.mjs'
import { readTexture } from './png.mjs'

const asset = (report, name) => report.assets.find(row => row.name === name)
const loadJson = path => readFile(path, 'utf8').then(JSON.parse)
const sample = image => [...image.rows.subarray(1, 1 + image.channels)]

export async function verifyHdrpBundle(root, source, query) {
  const original = await readFile(source)
  const inspected = await query('unity-bundle', source, '--inspect')
  const { material } = asset(inspected, 'HdrpCutout')
  assert.deepEqual([material.profile, material.shaderName], ['hdrp-lit', 'HDRP/Lit'])
  assert.ok(inspected.assets.some(row => row.classId === 48 && row.pathId === material.shader.pathId))
  assert.deepEqual(material.vectors._UVMappingMaskEmissive, [0, 1, 0, 0])
  assert.deepEqual(material.vectors._DoubleSidedConstants, [-1, -1, -1, 0])
  assert.deepEqual([material.numbers._AORemapMin, material.numbers._AORemapMax], [.125, .625])

  const result = await query('unity-bundle', source)
  assert.equal(result.status, 'completed')
  const manifest = await loadJson(join(result.output, 'manifest.json'))
  const mesh = asset(manifest, 'HdrpLitMesh')
  assert.equal(mesh.materialPreview, 'partial')
  assert.deepEqual(mesh.materialIssues, ['hdrp-specular-approximation', 'unsupported-uv-mapping'])
  const model = glb(await readFile(join(result.output, mesh.artifact.path)))
  const slots = model.document.meshes[0].primitives
  assert.equal(slots.length, 4)
  const [clip, specular, faded] = slots.map(row => model.document.materials[row.material])
  assert.deepEqual([clip.name, specular.name, faded.name], ['HdrpCutout', 'HdrpSpecular', 'HdrpAlpha'])
  assert.equal(slots[3].material, undefined)
  assert.ok(Number.isInteger(slots[3].attributes.POSITION))
  assert.ok(slots.every(slot => Number.isInteger(slot.attributes.TEXCOORD_1)))
  const uv = model.document.accessors[slots[0].attributes.TEXCOORD_1]
  const uvStart = model.document.bufferViews[uv.bufferView].byteOffset + (uv.byteOffset ?? 0)
  assert.deepEqual([model.bin.readFloatLE(uvStart), model.bin.readFloatLE(uvStart + 4)], [.125, .75])
  assert.deepEqual([clip.alphaMode, clip.alphaCutoff, clip.doubleSided], ['MASK', .375, true])
  const pbr = clip.pbrMetallicRoughness
  assert.deepEqual([pbr.metallicFactor, pbr.roughnessFactor, pbr.baseColorFactor[3]], [1, 1, 1])
  assert.deepEqual(sample(embedded(model, pbr.baseColorTexture)), [60, 120, 180, 122])
  assert.deepEqual(clip.occlusionTexture, pbr.metallicRoughnessTexture)
  assert.deepEqual(sample(embedded(model, clip.occlusionTexture)), [80, 79, 96])
  assert.deepEqual((await readTexture(manifest, result.output, 'HdrpMask')).pixel(0, 0), [64, 96, 170, 192])
  assert.deepEqual(sample(embedded(model, clip.normalTexture)), [162, 82, 241])
  for (const info of [pbr.baseColorTexture, pbr.metallicRoughnessTexture, clip.normalTexture]) {
    assert.deepEqual(info.extensions.KHR_texture_transform, { scale: [2, .5], offset: [.125, .25] })
    const { sampler } = model.document.textures[info.index]
    assert.deepEqual(model.document.samplers[sampler], { minFilter: 9728, magFilter: 9728, wrapS: 33071, wrapT: 33648 })
  }
  assert.deepEqual(clip.emissiveFactor, [1, .25, .125])
  assert.equal(clip.extensions.KHR_materials_emissive_strength.emissiveStrength, 2)
  assert.equal(clip.emissiveTexture.texCoord, 1)
  assert.deepEqual(clip.emissiveTexture.extensions.KHR_texture_transform, { scale: [.5, 2], offset: [.25, -1.125] })
  assert.deepEqual(sample(embedded(model, clip.emissiveTexture)), [70, 100, 140, 255])
  const spec = specular.extensions.KHR_materials_specular
  const specPbr = specular.pbrMetallicRoughness
  assert.equal(specPbr.metallicFactor, 0)
  assert.equal(specPbr.baseColorTexture.texCoord, 1)
  assert.equal(specPbr.metallicRoughnessTexture.texCoord, 1)
  assert.equal(spec.specularColorTexture.texCoord, 1)
  assert.deepEqual(spec.specularColorFactor.map(value => Math.round(value * 1000)), [5351, 1272, 25000])
  assert.deepEqual(sample(embedded(model, spec.specularColorTexture)), [170, 130, 90, 255])
  assert.deepEqual(sample(embedded(model, specPbr.metallicRoughnessTexture)), [96, 63, 64])
  const fade = faded.pbrMetallicRoughness
  assert.deepEqual([faded.alphaMode, fade.baseColorFactor[3], fade.metallicFactor, fade.roughnessFactor], ['BLEND', .5, .25, .375])

  const binding = await loadJson(join(result.output, asset(manifest, 'HdrpCutout').artifact.path))
  assert.equal(binding.textures.find(row => row.property === '_MainTex').active, false)
  assert.equal(binding.textures.find(row => row.property === '_EmissiveColorMap').texCoord, 1)
  assert.deepEqual(binding.textures.find(row => row.property === '_MaskMap').roles.map(role => role.role),
    ['metallic', 'ambientOcclusion', 'detailMask', 'roughness'])
  const { job } = await query('package-import', source)
  const destination = join(root, 'export')
  await mkdir(destination)
  const args = ['package-export', job.id, destination, '--asset', String(manifest.assets.indexOf(mesh))]
  const plan = await query(...args)
  assert.deepEqual([plan.assets, plan.unresolved], [13, 0])
  const exported = await query(...args, '--plan-key', plan.key)
  assert.deepEqual(await readFile(join(exported.directory, mesh.artifact.path)), await readFile(join(result.output, mesh.artifact.path)))
  assert.equal((await query('unity-bundle', source)).reused, true)
  assert.deepEqual(await readFile(source), original)
}
