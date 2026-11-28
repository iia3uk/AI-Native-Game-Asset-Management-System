import { open } from 'node:fs/promises'
import { dependencyLocation } from '../../analysis/asset-analysis.mjs'
import { encodePngScanlines } from '../../files/png.mjs'

const chunkLimit = 16 * 1024 ** 2
const pngMagic = Buffer.from('89504e470d0a1a0a', 'hex')

async function read(handle, size, offset) {
  const buffer = Buffer.alloc(size)
  let read = 0
  while (read < size) {
    const { bytesRead } = await handle.read(buffer, read, size - read, offset + read)
    if (!bytesRead) throw new Error('Incomplete glTF document.')
    read += bytesRead
  }
  return buffer
}

export async function inspectGltf(handle, ext) {
  const { size } = await handle.stat()
  let length = size
  let offset = 0
  let binary
  if (ext === 'glb') {
    const header = await read(handle, 20, 0)
    length = header.readUInt32LE(12)
    offset = 20
    if (header.toString('ascii', 0, 4) !== 'glTF' || header.readUInt32LE(4) !== 2 ||
        header.readUInt32LE(8) !== size || header.toString('ascii', 16) !== 'JSON' || length + offset > size) {
      throw new Error('Invalid glTF 2.0 container.')
    }
    if (length + offset + 8 <= size) {
      const chunk = await read(handle, 8, length + offset)
      const start = length + offset + 8
      const bytes = chunk.readUInt32LE(0)
      if (chunk.toString('latin1', 4) === 'BIN\0' && start + bytes <= size) binary = { start, bytes }
    }
  }
  if (length > chunkLimit) throw new Error('The glTF JSON exceeds the generation limit.')
  const document = JSON.parse((await read(handle, length, offset)).toString('utf8').replace(/^\uFEFF/, ''))
  if (document?.asset?.version !== '2.0') throw new Error('Defold export requires glTF 2.0.')
  return { document, binary }
}

async function embeddedImage(handle, document, binary, image) {
  const view = document.bufferViews?.[image.bufferView]
  if (view && binary && view.buffer === 0 && !document.buffers?.[0]?.uri) {
    const { byteLength, byteOffset = 0 } = view
    if (Number.isSafeInteger(byteLength) && byteLength > 0 && byteLength <= chunkLimit &&
        Number.isSafeInteger(byteOffset) && byteOffset >= 0 && byteOffset + byteLength <= binary.bytes) {
      return read(handle, byteLength, binary.start + byteOffset)
    }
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

export async function readModel(path, entry, emit, usePbr) {
  const handle = await open(path, 'r')
  try {
    const { document, binary } = await inspectGltf(handle, entry.source.ext)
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
          const bytes = await embeddedImage(handle, document, binary, image)
          if (bytes?.subarray(0, 8).equals(pngMagic)) texture = await emit('color-' + textureId + '.png', bytes)
          else if (bytes?.[0] === 0xff && bytes[1] === 0xd8) texture = await emit('color-' + textureId + '.jpg', bytes)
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
          texture = await emit('solid-' + materials.length + '.png', solidColor(pbr.baseColorFactor))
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
    return { skinned, clipCount, materials, limitations: [...limitations] }
  } finally {
    await handle.close()
  }
}
