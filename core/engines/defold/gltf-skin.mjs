import { posix } from 'node:path'
import { dependencyLocation } from '../../analysis/asset-analysis.mjs'
import { skinAccessorReader, unsupportedSkin } from './gltf-skin-input.mjs'

const bonesPerVertex = 4
const vertexLimit = 1_000_000
const attribute = /^(?:JOINTS|WEIGHTS)_([0-9]+)$/
const compactBuffer = 'skin-weights.bin'

function extendedPrimitives(document) {
  const counts = new Map()
  for (const { mesh, skin } of document.nodes ?? []) {
    if (mesh === undefined || skin === undefined) continue
    const joints = document.skins?.[skin]?.joints
    const count = Array.isArray(joints) ? joints.length : 0
    counts.set(mesh, Math.min(count, counts.get(mesh) ?? count))
  }
  return (document.meshes ?? []).flatMap((mesh, index) => (mesh.primitives ?? []).flatMap(primitive => {
    const streams = Object.keys(primitive.attributes ?? {}).filter(key => attribute.test(key))
    if (!streams.some(key => Number(attribute.exec(key)[1]) > 0)) return []
    const jointCount = counts.get(index)
    const sets = streams.length / 2
    const count = document.accessors?.[primitive.attributes.POSITION]?.count
    if (!Number.isSafeInteger(count) || count < 1 || count > vertexLimit || !jointCount ||
        jointCount > 65536 || !Number.isInteger(sets) || sets < 2 || sets > 8 ||
        primitive.extensions?.KHR_draco_mesh_compression) throw unsupportedSkin()
    const pairs = Array.from({ length: sets }, (_, i) =>
      [primitive.attributes['JOINTS_' + i], primitive.attributes['WEIGHTS_' + i]])
    if (pairs.flat().some(index => !Number.isSafeInteger(index) || index < 0)) throw unsupportedSkin()
    return [{ attributes: primitive.attributes, streams, pairs, count, jointCount }]
  }))
}

async function writeInfluences(task, reader, signal) {
  const { pairs, count, jointCount } = task
  const readers = []
  for (const [joints, weights] of pairs) {
    readers.push([await reader(joints, count, true), await reader(weights, count, false)])
  }
  const joints = Buffer.alloc(count * bonesPerVertex * 2)
  const weights = Buffer.alloc(count * bonesPerVertex * 4)
  const influences = new Map()
  let trimmedVertices = 0
  let maxDiscarded = 0
  for (let i = 0; i < count; i++) {
    if (i % 4096 === 0) signal.throwIfAborted()
    influences.clear()
    for (const [jointAt, weightAt] of readers) {
      for (let slot = 0; slot < bonesPerVertex; slot++) {
        const joint = jointAt(i, slot)
        const weight = weightAt(i, slot)
        if (joint >= jointCount || !Number.isFinite(weight) || weight < 0 || weight > 1) throw unsupportedSkin()
        if (weight > 0) influences.set(joint, (influences.get(joint) ?? 0) + weight)
      }
    }
    const ordered = [...influences].sort((a, b) => b[1] - a[1] || a[0] - b[0])
    if (!ordered.length) throw unsupportedSkin()
    const strongest = ordered.slice(0, bonesPerVertex)
    const kept = strongest.reduce((sum, pair) => sum + pair[1], 0)
    if (ordered.length > bonesPerVertex) {
      trimmedVertices++
      const total = ordered.reduce((sum, pair) => sum + pair[1], 0)
      maxDiscarded = Math.max(maxDiscarded, (total - kept) / total)
    }
    for (const [slot, [joint, weight]] of strongest.entries()) {
      const at = i * bonesPerVertex + slot
      joints.writeUInt16LE(joint, at * 2)
      weights.writeFloatLE(weight / kept, at * 4)
    }
  }
  return { joints, weights, trimmedVertices, maxDiscarded }
}

function rebaseBuffers(document, entry, generated, binary) {
  const uri = path => posix.relative(posix.dirname(generated), path).split('/').map(encodeURIComponent).join('/')
  for (const item of [...document.buffers, ...(document.images ?? [])]) {
    if (item.uri === undefined) continue
    const link = dependencyLocation(entry.entry, item.uri, { uri: true })
    if (link.location === 'embedded') continue
    if (!link.path || !entry.files.includes(link.path)) throw unsupportedSkin()
    item.uri = uri(link.path)
  }
  const first = document.buffers[0]
  if (first.uri !== undefined) return
  if (!binary || !Number.isSafeInteger(first.byteLength) || first.byteLength < 0 ||
      first.byteLength > binary.bytes) throw unsupportedSkin()
  // A glTF buffer can reference a byte range of the unchanged GLB. Reuse its
  // BIN data for geometry, embedded images, inverse binds and animation.
  for (const view of document.bufferViews) {
    if (view.buffer === 0) {
      const offset = view.byteOffset ?? 0
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(view.byteLength) ||
          view.byteLength < 0 || offset + view.byteLength > first.byteLength) throw unsupportedSkin()
      view.byteOffset = binary.start + offset
    }
    const compressed = view.extensions?.EXT_meshopt_compression
    if (compressed?.buffer === 0) throw unsupportedSkin()
  }
  first.uri = uri(entry.entry)
  first.byteLength = binary.size
}

export async function prepareDefoldSkin(source, generated, emit, signal) {
  const { entry, document, binary } = source
  const tasks = extendedPrimitives(document)
  if (!tasks.length) return null
  const reader = skinAccessorReader(source, signal)
  const stats = { vertices: 0, trimmedVertices: 0, maxDiscardedWeight: 0 }
  const chunks = []
  const buffer = document.buffers.length
  let offset = 0
  for (const task of tasks) {
    stats.vertices += task.count
    if (stats.vertices > vertexLimit) throw unsupportedSkin()
    const data = await writeInfluences(task, reader, signal)
    stats.trimmedVertices += data.trimmedVertices
    stats.maxDiscardedWeight = Math.max(stats.maxDiscardedWeight, data.maxDiscarded)
    for (const key of task.streams) delete task.attributes[key]
    for (const [key, chunk, componentType] of [
      ['JOINTS_0', data.joints, 5123], ['WEIGHTS_0', data.weights, 5126],
    ]) {
      const bufferView = document.bufferViews.push({ buffer, byteOffset: offset, byteLength: chunk.length, target: 34962 }) - 1
      task.attributes[key] = document.accessors.push({ bufferView, componentType, count: task.count, type: 'VEC4' }) - 1
      chunks.push(chunk)
      offset += chunk.length
    }
  }
  rebaseBuffers(document, entry, generated, binary)
  document.buffers.push({ uri: compactBuffer, byteLength: offset })
  await emit('skin/' + compactBuffer, Buffer.concat(chunks, offset))
  await emit('skin/' + posix.basename(generated), JSON.stringify(document) + '\n')
  return stats
}
