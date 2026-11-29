import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { encodeGlb } from '../core/conversion/glb.mjs'
import { bundleGlbParts } from '../core/conversion/unity/bundle-glb-parts.mjs'
import { addPrefabSources, coveredPrefabSource } from '../core/catalog/projects/handoff/unity-prefab-sources.mjs'
import { restoreUnityModelRemaps } from '../core/conversion/unity/materials/model-remap/publish.mjs'
import { fileInfo } from '../core/files/asset-files.mjs'
import { encodePngScanlines } from '../core/files/png.mjs'
import { readPngRgb } from '../core/files/png-rgb.mjs'
import { unityModelRemaps } from '../core/materials/unity/model-remaps.mjs'
import { unityTextureImporter } from '../core/materials/unity/texture-importer.mjs'
import { parseUnityMaterial } from '../core/materials/unity/yaml.mjs'
import { model } from '../examples/defold-demo/media.mjs'
import { testDirectory } from './server-fixture.mjs'

const id = digit => digit.repeat(32)
const texId = { base: id('1'), metal: id('2'), normal: id('3'), ao: id('4') }
const matId = id('7')

test('automatic Defold collections keep independent FBX geometry, rig and maps that the Prefab does not cover', () => {
  const base = { path: 'Source/Paint.png', sha256: 'a'.repeat(64) }
  const normal = { path: 'Source/Normal.png', sha256: 'b'.repeat(64) }
  const receipt = { guid: id('9'), sha256: 'c'.repeat(64), fileIDs: ['-123'], triangles: 12 }
  const coverage = new Map()
  const metrics = { triangles: 12, meshes: 1, skins: 0, animations: 0, textures: 1 }
  const scene = { triangles: 12, meshes: 1, bones: 0, animations: 0, morphTargets: 0 }
  const candidate = { sourceModel: { guid: receipt.guid, sha256: receipt.sha256, scene }, embeddedTextures: [base] }
  addPrefabSources(coverage, { ownedSourceModels: [receipt], embeddedTextures: [base] }, metrics)
  assert.equal(coveredPrefabSource(coverage, candidate, metrics), true)
  assert.equal(coveredPrefabSource(coverage, { ...candidate, embeddedTextures: [] }, metrics), false)
  assert.equal(coveredPrefabSource(coverage, { ...candidate, embeddedTextures: [base, normal] }, metrics), false)
  assert.equal(coveredPrefabSource(coverage, { ...candidate, sourceModel: { ...candidate.sourceModel, sha256: 'd'.repeat(64) } },
    metrics), false)
  assert.equal(coveredPrefabSource(coverage, { ...candidate, sourceModel: { ...candidate.sourceModel,
    scene: { ...scene, morphTargets: 1 } } }, metrics), false)
  assert.equal(coveredPrefabSource(coverage, candidate, { ...metrics, skins: 1 }), false)
  assert.equal(coveredPrefabSource(coverage, { ...candidate, sourceModel: { ...candidate.sourceModel,
    scene: { ...scene, triangles: 16, meshes: 2 } } }, { ...metrics, triangles: 16, meshes: 2 }), false)
})
const meta = (name, fid = '2100000') => '  - first:\n      type: UnityEngine:Material\n' +
  '      assembly: UnityEngine.CoreModule\n      name: ' + name + '\n    second: {fileID: ' + fid + ', guid: ' + matId + ', type: 2}\n'
const props = `%YAML 1.1
--- !u!21 &2100000
Material:
  m_Name: Assigned
  m_Shader: {fileID: 46, guid: 0000000000000000f000000000000000, type: 0}
  m_ShaderKeywords: _METALLICGLOSSMAP _NORMALMAP
  m_SavedProperties:
    m_TexEnvs:
` + [['_MainTex', 'base'], ['_MetallicGlossMap', 'metal'], ['_BumpMap', 'normal'], ['_OcclusionMap', 'ao']]
  .map(([property, key]) => '    - ' + property + ':\n        m_Texture: {fileID: 2800000, guid: ' + texId[key] +
    ', type: 3}\n        m_Scale: {x: 2, y: 0.5}\n        m_Offset: {x: 0.125, y: 0.25}\n').join('') +
  '    m_Floats:\n    - _GlossMapScale: 0.5\n    - _BumpScale: 1\n    - _OcclusionStrength: 0.75\n'

test('explicit Unity FBX material remaps preserve unrelated GLB slots and read exact texture inputs', async t => {
  const root = await testDirectory(t)
  await mkdir(join(root, 'Source'))
  const bytes = {
    base: encodePngScanlines(1, 1, Buffer.from([0, 203, 71, 18]), { srgb: true }),
    metal: encodePngScanlines(1, 1, Buffer.from([0, 144, 1, 2, 128]), { alpha: true, linear: true }),
    normal: encodePngScanlines(1, 1, Buffer.from([0, 128, 192, 235]), { linear: true }),
    ao: encodePngScanlines(1, 1, Buffer.from([0, 1, 93, 2]), { linear: true }),
  }
  const byGuid = new Map([[matId, { kind: 'material' }]])
  const textureImporters = new Map()
  for (const [key, png] of Object.entries(bytes)) {
    const output = 'Source/' + key + '.png'
    await writeFile(join(root, output), png)
    byGuid.set(texId[key], { id: texId[key], kind: 'texture', output, size: png.length,
      hash: createHash('sha256').update(png).digest('hex') })
    textureImporters.set(texId[key], unityTextureImporter('TextureImporter:\n  mipmaps:\n    enableMipMap: 1\n    sRGBTexture: ' +
      Number(key === 'base') + '\n  textureSettings:\n    filterMode: 1\n    aniso: 1\n    wrapU: 1\n    wrapV: 0\n' +
      '  textureType: ' + Number(key === 'normal') + '\n  flipGreenChannel: 1\n'))
  }
  const sources = { byGuid, textureImporters, materialSources: new Map([[matId, parseUnityMaterial(props)]]) }
  const parts = bundleGlbParts(model(false))
  const { document, data } = parts
  document.materials[0].name = 'Mapped'
  document.materials.push({ name: 'Keep', pbrMetallicRoughness: { baseColorTexture: { index: 1 } } }, { name: 'Wrong ID' })
  document.textures.push({ source: 0 })
  const [mesh] = document.meshes
  const [primitive] = mesh.primitives
  mesh.primitives.push({ ...structuredClone(primitive), material: 1 }, { ...structuredClone(primitive), material: 2 })
  const relative = 'fixture.glb'
  await writeFile(join(root, relative), encodeGlb(document, [data], data.length))
  const file = await fileInfo(root, relative)
  const remaps = unityModelRemaps('ModelImporter:\n  externalObjects:\n' + meta('Mapped') + meta('Wrong ID', '2100001') +
    meta('Keep') + meta('Keep') + 'OtherImporter:\n  externalObjects:\n' + meta('Other'))
  assert.deepEqual(remaps.slots.map(slot => slot.name), ['Mapped', 'Wrong ID', 'Keep', 'Keep'])
  const restored = await restoreUnityModelRemaps(file, remaps, sources, root, { remaining: 1e6, remainingPixels: 1000 }, AbortSignal.timeout(5_000))
  assert.equal(restored.bindings.slots, 1)
  assert.equal(restored.bindings.status, 'partial')
  assert.deepEqual(new Set(restored.bindings.channels), new Set(['baseColor', 'metallicRoughness', 'normal', 'occlusion']))
  assert.deepEqual(new Set(restored.issues), new Set(['unity-model-remap-material-unavailable', 'unity-model-remap-slot-unavailable']))
  assert.equal(restored.sources.length, 4)
  const result = bundleGlbParts(await readFile(file.path))
  const [assigned, keep, wrong] = result.document.materials
  assert.deepEqual(keep, document.materials[1])
  assert.deepEqual(wrong, document.materials[2])
  assert.deepEqual(result.document.textures.slice(0, 2), document.textures)
  const image = map => {
    const texture = result.document.textures[map.index]
    const { bufferView } = result.document.images[texture.source]
    const view = result.document.bufferViews[bufferView]
    return result.data.subarray(view.byteOffset, view.byteOffset + view.byteLength)
  }
  const { baseColorTexture, metallicRoughnessTexture } = assigned.pbrMetallicRoughness
  assert.deepEqual(image(baseColorTexture), bytes.base)
  assert.deepEqual(result.document.samplers[result.document.textures[baseColorTexture.index].sampler],
    { wrapS: 33071, wrapT: 10497, magFilter: 9729, minFilter: 9985 })
  assert.deepEqual(baseColorTexture.extensions.KHR_texture_transform, { scale: [2, 0.5], offset: [0.125, 0.25] })
  assert.deepEqual([...readPngRgb(image(metallicRoughnessTexture)).rows], [0, 255, 191, 144])
  assert.equal(readPngRgb(image(assigned.normalTexture)).rows[2], 63)
  assert.deepEqual([...readPngRgb(image(assigned.occlusionTexture)).rows], [0, 93, 93, 93])
  assert.deepEqual(result.data.subarray(0, data.length), data)
  assert.deepEqual(result.document.accessors, document.accessors)
})
