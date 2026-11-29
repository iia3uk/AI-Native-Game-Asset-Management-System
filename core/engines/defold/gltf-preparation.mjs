import { posix } from 'node:path'
import { dependencyLocation } from '../../analysis/asset-analysis.mjs'
import { IndexInputError } from '../../index/index-errors.mjs'
import { prepareDefoldSkin } from './gltf-skin.mjs'
import { prepareDefoldAnimation } from './gltf-animation.mjs'
import { prepareDefoldVectors } from './gltf-vectors.mjs'
import { prepareDefoldPositionBounds } from './gltf-bounds.mjs'

const dataName = 'model-data.bin'
const unsupported = () => new IndexInputError(
  'Не удалось подготовить ссылки на ресурсы glTF для Defold.', { code: 'defold-model-buffer' })

function rebaseBuffers(document, entry, generated, binary) {
  const uri = path => posix.relative(posix.dirname(generated), path).split('/').map(encodeURIComponent).join('/')
  for (const item of [...document.buffers, ...(document.images ?? [])]) {
    if (item.uri === undefined) continue
    const link = dependencyLocation(entry.entry, item.uri, { uri: true })
    if (link.location === 'embedded') continue
    if (!link.path || !entry.files.includes(link.path)) throw unsupported()
    item.uri = uri(link.path)
  }
  const first = document.buffers[0]
  if (first.uri !== undefined) return
  if (!binary || !Number.isSafeInteger(first.byteLength) || first.byteLength < 0 ||
      first.byteLength > binary.bytes) throw unsupported()
  // Reuse the original GLB buffer for unchanged geometry, images and animation.
  for (const view of document.bufferViews) {
    if (view.buffer === 0) {
      const offset = view.byteOffset ?? 0
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(view.byteLength) ||
          view.byteLength < 0 || offset + view.byteLength > first.byteLength) throw unsupported()
      view.byteOffset = binary.start + offset
    }
    if (view.extensions?.EXT_meshopt_compression?.buffer === 0) throw unsupported()
  }
  first.uri = uri(entry.entry)
  first.byteLength = binary.size
}

export async function prepareDefoldModel(source, generated, emit, signal) {
  const { document, entry, binary } = source
  const chunks = []
  const buffer = document.buffers?.length ?? 0
  let offset = 0
  function append({ bytes, ...accessor }, target) {
    const bufferView = document.bufferViews.push({ buffer, byteOffset: offset, byteLength: bytes.length,
      ...(target && { target }) }) - 1
    chunks.push(bytes)
    offset += bytes.length
    return document.accessors.push({ bufferView, ...accessor }) - 1
  }
  const skinWeights = document.skins?.length ? await prepareDefoldSkin(source, append, signal) : null
  const animationSamples = await prepareDefoldAnimation(source, append, signal)
  const { tangentVectors, normalAccessors } = await prepareDefoldVectors(source, append, signal)
  const positionBounds = await prepareDefoldPositionBounds(source, signal)
  if (!offset && !positionBounds) return null
  rebaseBuffers(document, entry, generated, binary)
  if (offset) {
    document.buffers.push({ uri: dataName, byteLength: offset })
    await emit('prepared/' + dataName, Buffer.concat(chunks, offset))
  }
  await emit('prepared/' + posix.basename(generated), JSON.stringify(document) + '\n')
  return { skinWeights, animationSamples, tangentVectors,
    ...(normalAccessors && { normalAccessors }), ...(positionBounds && { positionBounds }) }
}
