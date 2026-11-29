import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { dependencyLocation } from '../../analysis/asset-analysis.mjs'
import { encodePngScanlines } from '../../files/png.mjs'
import { inspectGltf, readGltfBuffer } from './gltf-document.mjs'
import { prepareDefoldModel } from './gltf-preparation.mjs'

const imageLimit = 16 * 1024 ** 2
const pngMagic = Buffer.from('89504e470d0a1a0a', 'hex')

async function embeddedImage(source, image) {
  const view = source.document.bufferViews?.[image.bufferView]
  if (view) {
    const { byteLength, byteOffset = 0 } = view
    return byteLength <= imageLimit && !view.extensions?.EXT_meshopt_compression
      ? readGltfBuffer(source, view.buffer, byteOffset, byteLength) : null
  }
  const data = typeof image.uri === 'string' &&
    /^data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(image.uri)
  return data ? Buffer.from(data[1], 'base64') : null
}

function solidColor(factor = [1, 1, 1, 1]) {
  const rgba = [0]
  for (let channel = 0; channel < 4; channel++) {
    const value = Number.isFinite(factor?.[channel]) ? Math.min(1, Math.max(0, factor[channel])) : 1
    const color = channel === 3 ? value : value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055
    rgba.push(Math.round(color * 255))
  }
  return encodePngScanlines(1, 1, Buffer.from(rgba), { alpha: true, srgb: true })
}

const pbrMaps = [
  ['PbrMetallicRoughness_baseColorTexture', material => material.pbrMetallicRoughness?.baseColorTexture],
  ['PbrMetallicRoughness_metallicRoughnessTexture', material => material.pbrMetallicRoughness?.metallicRoughnessTexture],
  ['PbrMaterial_normalTexture', material => material.normalTexture],
  ['PbrMaterial_occlusionTexture', material => material.occlusionTexture],
  ['PbrMaterial_emissiveTexture', material => material.emissiveTexture],
]

export async function readModel(root, entry, { writeTexture, usePbr, preparedScene, emit, signal }) {
  const handle = await open(join(root, entry.entry), 'r')
  try {
    const { document, binary } = await inspectGltf(handle, entry.source.ext)
    const source = { root, entry, document, handle, binary }
    for (const item of [...(document.buffers ?? []), ...(document.images ?? [])]) {
      if (item.uri === undefined) continue
      const link = dependencyLocation(entry.entry, item.uri, { uri: true })
      if (link.location !== 'embedded' && (!link.path || !entry.files.includes(link.path))) {
        throw new Error('The glTF references a resource outside the verified export.')
      }
    }
    const skinned = Array.isArray(document.skins) && document.skins.length > 0
    const clipCount = Array.isArray(document.animations) ? document.animations.length : 0
    const textures = new Map()
    const limitations = new Set()
    if (document.extensionsRequired?.length) limitations.add('required-gltf-extensions')
    const materials = []
    if (Array.isArray(document.materials) && document.materials.length > 256) {
      throw new Error('The glTF exceeds the material slot limit.')
    }
    async function imagePath(map) {
      const textureId = document.textures?.[map?.index]?.source
      const image = document.images?.[textureId]
      let texture = textures.get(textureId)
      if (image && !texture) {
        const link = dependencyLocation(entry.entry, image.uri, { uri: true, embedded: image.bufferView !== undefined })
        if (link.path && entry.files.includes(link.path)) texture = link.path
        else if (link.location === 'embedded') {
          const bytes = await embeddedImage(source, image)
          if (bytes?.subarray(0, 8).equals(pngMagic)) texture = await writeTexture('png', bytes)
          else if (bytes?.[0] === 0xff && bytes[1] === 0xd8) texture = await writeTexture('jpg', bytes)
        }
        if (texture) textures.set(textureId, texture)
      }
      return texture
    }
    for (const material of document.materials ?? []) {
      const pbr = material.pbrMetallicRoughness ?? {}
      const bindings = []
      if (usePbr) {
        for (const [sampler, select] of pbrMaps) {
          const map = select(material)
          if (!map) continue
          const texture = await imagePath(map)
          if (texture) bindings.push({ sampler, texture })
          else limitations.add('unavailable-material-map')
          if (map.texCoord > 0 || map.extensions) limitations.add('material-map-uv')
        }
      } else {
        const colorMap = pbr.baseColorTexture
        let texture = await imagePath(colorMap)
        if (!texture) {
          if (colorMap) limitations.add('unavailable-base-color')
          texture = await writeTexture('png', solidColor(pbr.baseColorFactor))
        } else if (pbr.baseColorFactor?.some?.(value => value !== 1)) limitations.add('base-color-tint')
        if (colorMap?.texCoord > 0 || colorMap?.extensions) limitations.add('material-map-uv')
        bindings.push({ sampler: 'tex0', texture })
      }
      if (material.normalTexture || material.occlusionTexture || material.emissiveTexture || pbr.metallicRoughnessTexture ||
          pbr.metallicFactor !== undefined || pbr.roughnessFactor !== undefined ||
          material.emissiveFactor || material.extensions || material.doubleSided ||
          (material.alphaMode && material.alphaMode !== 'OPAQUE')) {
        if (!usePbr) limitations.add('material-rendering')
        else if (material.extensions || material.alphaMode === 'BLEND') limitations.add('pbr-material-review')
      }
      materials.push({ name: typeof material.name === 'string' && material.name.length <= 256 &&
        !/[\u0000-\u001f\u007f]/.test(material.name) ? material.name : '', bindings })
    }
    const prepared = await prepareDefoldModel(source, preparedScene, emit, signal)
    if (prepared?.skinWeights?.trimmedVertices) limitations.add('skin-influences-reduced')
    return { skinned, clipCount, materials, limitations: [...limitations], prepared }
  } finally {
    await handle.close()
  }
}
