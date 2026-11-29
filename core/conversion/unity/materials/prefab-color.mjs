import { readFile, writeFile } from 'node:fs/promises'
import { posix } from 'node:path'
import { encodeGlb } from '../../glb.mjs'
import { bundleGlbParts } from '../bundle-glb-parts.mjs'
import { fileInfo } from '../../../files/asset-files.mjs'
import { readVerifiedFile } from '../../../files/read-verified.mjs'
import { embeddedPng } from '../../../files/png-structure.mjs'
import { describeUnityMaterial } from '../../../materials/unity/describe.mjs'

const MiB = 1024 ** 2
const transform = 'KHR_texture_transform'
const validUV = values => Array.isArray(values) && values.length === 2 &&
  values.every(value => Number.isFinite(value) && Math.abs(value) <= 1e4)

async function textureImage(binding, sources, output, bridge, signal) {
  const source = sources.byGuid.get(binding.textureGuid)
  if (!source?.output) return null
  const importer = sources.textureImporters?.get(source.id)
  if (importer?.colorSpace === 'linear' || importer?.normalMap) return null
  const direct = binding.textureFileId === '2800000' && /\.png$/i.test(source.output)
  const products = direct ? [] : (bridge?.results.get(source.id)?.products ?? []).filter(product =>
    product.role === 'texture' && product.format === 'png' && !product.issue &&
    product.guid === source.id && product.fileID === binding.textureFileId && product.colorSpace === 'srgb')
  const [product] = products
  if (!direct && products.length !== 1) return null
  const root = direct ? output : bridge.outputRoot
  const path = direct ? source.output : source.id + '/' + product.number + '.png'
  const file = await fileInfo(root, path)
  if (!file || file.info.size > 18 * MiB || (direct && file.info.size !== source.size)) return null
  const changed = () => new Error('Staged Unity prefab texture changed.')
  const { prefix: bytes, hash } = await readVerifiedFile(root, file, { capture: file.info.size, changed, signal })
  if (direct && hash !== source.hash) throw changed()
  const dimensions = bytes && embeddedPng(bytes, 0)
  if (!dimensions || dimensions.end !== bytes.length ||
      (product && (product.width !== dimensions.width || product.height !== dimensions.height))) return null
  return { bytes, name: posix.basename(source.output),
    evidence: direct ? { path: source.output, sha256: source.hash } : null }
}

export async function restorePrefabColor(file, bindings, sources, output, bridge, signal) {
  const restoredSources = new Map()
  const issues = new Set()
  if (!Array.isArray(bindings) || bindings.length > 128 || !sources.materialSources) return {}
  const slots = bindings.filter(row => typeof row?.name === 'string').map(row => {
    const material = sources.materialSources.get(row.guid)
    if (!material || material.fileID !== row.fileID) return row
    const description = describeUnityMaterial(material, {}, () => null)
    const [base, extra] = description.textures.filter(slot => slot.reference?.fileID !== '0' &&
      slot.roles.some(role => role.role === 'baseColor'))
    if (!base?.reference?.guid || extra) return row
    return { ...row, textureGuid: base.reference.guid, textureFileId: base.reference.fileID,
      scale: base.scale ?? [1, 1], offset: base.offset ?? [0, 0] }
  })
  if (!slots.some(row => row.textureGuid)) return {}
  const missing = () => ({ issues: ['unity-prefab-base-color-unavailable'] })
  if (file.info.size > 128 * MiB) return missing()
  const parts = bundleGlbParts(await readFile(file.path, { signal }))
  if (!parts || parts.document.buffers?.length !== 1 || parts.document.buffers[0].uri ||
      !Array.isArray(parts.document.bufferViews)) return missing()
  const { document, data } = parts
  const used = new Map()
  for (const mesh of document.meshes ?? []) for (const primitive of mesh.primitives ?? []) {
    if (Number.isSafeInteger(primitive.material)) {
      const uv = Number.isSafeInteger(primitive.attributes?.TEXCOORD_0)
      used.set(primitive.material, (used.get(primitive.material) ?? true) && uv)
    }
  }
  const materials = document.materials ?? []
  const buffers = [data]
  let size = data.length
  const created = new Map()
  const extensions = new Set(document.extensionsUsed)
  let bindingsRestored = 0
  for (const [id, material] of materials.entries()) {
    if (material.pbrMetallicRoughness?.baseColorTexture || !used.has(id)) continue
    const matches = slots.filter(row => row.name === material.name)
    if (!matches.some(row => row.textureGuid)) continue
    const [binding] = matches
    if (!used.get(id) || matches.length !== 1 || !validUV(binding.scale) || !validUV(binding.offset) ||
        !/^[a-f\d]{32}$/.test(binding.textureGuid ?? '') || !/^-?\d{1,20}$/.test(binding.textureFileId ?? '')) {
      issues.add('unity-prefab-base-color-unavailable')
      continue
    }
    const key = binding.textureGuid + ':' + binding.textureFileId
    if (!created.has(key)) {
      const image = await textureImage(binding, sources, output, bridge, signal)
      if (!image || size - data.length + image.bytes.length > 32 * MiB) {
        issues.add('unity-prefab-base-color-unavailable')
        continue
      }
      const view = document.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: image.bytes.length }) - 1
      document.images ??= []
      document.textures ??= []
      const imageIndex = document.images.push({ name: image.name, bufferView: view, mimeType: 'image/png' }) - 1
      created.set(key, document.textures.push({ source: imageIndex }) - 1)
      const padding = (4 - image.bytes.length % 4) % 4
      buffers.push(image.bytes, Buffer.alloc(padding))
      size += image.bytes.length + padding
      if (image.evidence) restoredSources.set(image.evidence.path, image.evidence)
    }
    const info = { index: created.get(key) }
    const [sx, sy] = binding.scale
    const [ox, oy] = binding.offset
    if (sx !== 1 || sy !== 1 || ox !== 0 || oy !== 0) {
      info.extensions = { [transform]: { scale: [sx, sy], offset: [ox, 1 - sy - oy] } }
      extensions.add(transform)
    }
    material.pbrMetallicRoughness ??= {}
    material.pbrMetallicRoughness.baseColorTexture = info
    bindingsRestored++
  }
  if (created.size) {
    if (extensions.size) document.extensionsUsed = [...extensions]
    document.buffers[0].byteLength = size
    await writeFile(file.path, encodeGlb(document, buffers, size), { signal })
  }
  return { restored: created.size, bindingsRestored, sources: [...restoredSources.values()], issues: [...issues] }
}
