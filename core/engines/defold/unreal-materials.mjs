import { posix } from 'node:path'
import { dependencyLocation } from '../../analysis/asset-analysis.mjs'
import { fileInfo, readBoundedText } from '../../files/asset-files.mjs'
import { readVerifiedFile } from '../../files/read-verified.mjs'
import { IndexConflictError } from '../../index/index-errors.mjs'
import { viewerMaterialSlots } from '../../materials/unreal/viewer-properties.mjs'
import { restoreLegacyGeometry } from './gltf-geometry.mjs'

const normalize = value => value.normalize('NFC').toLowerCase()
const documentLimit = 1024 ** 2
const dumpLimit = 16 * 1024
const changed = () => new IndexConflictError('Материал UE Viewer изменился. Пересканируйте библиотеку.')

function unique(index, libraryId, key, accept) {
  const result = index.search({ q: key, libraryId, limit: 100 })
  if (result.nextOffset !== null) return null
  const matches = result.assets.filter(asset => normalize(posix.basename(asset.name, '.' + asset.ext)) === normalize(key) &&
    accept(asset))
  return matches.length === 1 ? matches[0] : null
}

export async function viewerMaterialPlan(index, asset, limits, signal) {
  const path = asset.path
  const mark = /(?:^|\/)UEViewer\//.exec(path)
  if (asset.ext !== 'gltf' || !mark) return []
  const group = path.slice(0, mark.index + Number(mark[0][0] === '/'))
  const viewer = group + 'UEViewer/'
  const model = await fileInfo(asset.root, path)
  if (!model || model.info.size > documentLimit) return []
  const payload = await readVerifiedFile(asset.root, model, { capture: model.info.size, changed, signal })
  if (payload.hash !== asset.hash) throw changed()
  const document = JSON.parse(payload.prefix.toString('utf8').replace(/^\uFEFF/, ''))
  if (!Array.isArray(document.materials) || document.materials.length > 128) return []
  const bindings = []
  for (const [indexInModel, material] of document.materials.entries()) {
    signal.throwIfAborted()
    const name = typeof material?.name === 'string' ? material.name.trim() : ''
    if (!name || name.length > 128 || material.pbrMetallicRoughness?.baseColorTexture) continue
    const dump = unique(index, asset.libraryId, name, item => item.ext === 'mat' && item.path.startsWith(viewer))
    if (!dump) continue
    const file = await fileInfo(asset.root, dump.path)
    if (!file || file.info.size > dumpLimit) continue
    const data = await readVerifiedFile(asset.root, file, { capture: file.info.size, changed, signal })
    if (data.hash !== dump.hash) throw changed()
    const { Diffuse, Normal } = viewerMaterialSlots(data.prefix.toString('utf8'))
    const image = name => {
      if (!name) return null
      const row = unique(index, asset.libraryId, name, item => ['png', 'jpg', 'jpeg'].includes(item.ext) &&
        item.path.startsWith(group))
      if (!row) return null
      const { width, height } = index.inspect(row.id, { libraryIds: [asset.libraryId] })?.analysis.metrics ?? {}
      return width > 0 && height > 0 && Math.max(width, height) <= (limits.maxTextureEdge ?? Infinity) ? row.path : null
    }
    const baseColor = image(Diffuse)
    if (!baseColor) continue
    const normal = material.normalTexture ? null : image(Normal)
    bindings.push({ ordinal: indexInModel, baseColor, ...(normal && { normal }), evidence: dump.hash })
  }
  return bindings
}

export async function restoreViewerMaterials(stage, entry, generated, emit) {
  const original = entry.entry
  const text = await readBoundedText(stage, original, documentLimit)
  if (!text) throw changed()
  const document = JSON.parse(text.replace(/^\uFEFF/, ''))
  const products = await restoreLegacyGeometry(stage, entry, document)
  const relativeUri = path => posix.relative(posix.dirname(generated), path).split('/').map(encodeURIComponent).join('/')
  document.images ??= []
  document.textures ??= []
  for (const item of [...(document.buffers ?? []), ...document.images]) {
    if (item.uri === undefined) continue
    const link = dependencyLocation(original, item.uri, { uri: true })
    if (link.location === 'embedded') continue
    if (!link.path || !entry.files.includes(link.path)) throw changed()
    item.uri = relativeUri(link.path)
  }
  const image = path => {
    if (!entry.files.includes(path) || !/\.(?:png|jpe?g)$/i.test(path)) throw changed()
    const source = document.images.push({ uri: relativeUri(path) }) - 1
    return { index: document.textures.push({ source }) - 1 }
  }
  for (const binding of entry.unrealMaterials) {
    if (!Number.isInteger(binding.ordinal) || binding.ordinal < 0 || binding.ordinal >= 128) throw changed()
    const material = document.materials?.[binding.ordinal]
    if (!material || material.pbrMetallicRoughness?.baseColorTexture) throw changed()
    material.pbrMetallicRoughness = { ...material.pbrMetallicRoughness, baseColorTexture: image(binding.baseColor) }
    if (binding.normal && !material.normalTexture) material.normalTexture = image(binding.normal)
  }
  const related = [...entry.files]
  for (const [index, { attributes, key, data, size }] of products.entries()) {
    const name = key.toLowerCase() + '-' + index + '.bin'
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
    related.push(await emit(name, bytes))
    const buffer = document.buffers.push({ uri: name, byteLength: bytes.length }) - 1
    const bufferView = document.bufferViews.push({ buffer, byteLength: bytes.length, target: 34962 }) - 1
    attributes[key] = document.accessors.push({ bufferView, componentType: 5126, count: data.length / size, type: 'VEC' + size }) - 1
  }
  await emit('material-bound.gltf', JSON.stringify(document, null, 2) + '\n')
  return { ...entry, entry: generated, files: related }
}
