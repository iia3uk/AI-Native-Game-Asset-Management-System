import { unityCollection, unityField, unquote } from '../../../materials/unity/yaml.mjs'
import { objectDocuments, requirePrefab } from './documents.mjs'
import { coordinateLimit, hex, integer, meshLayout as layout, readVertexLayout } from './vertex-layout.mjs'
import { readTextSkin, skinLayout } from './skin/mesh.mjs'

const attributes = new Map([[0, ['POSITION', 3]], [1, ['NORMAL', 3]], [2, ['TANGENT', 4]],
  [3, ['COLOR_0', 4]], ...Array.from({ length: 8 }, (_, i) => [4 + i, ['TEXCOORD_' + i, 2]])])

function readAttributes({ raw, count, channels }, signal) {
  const result = new Map()
  for (const [channel, { start, stride, offset, format, dimension, width }] of channels) {
    if (channel >= 12) continue
    const spec = attributes.get(channel)
    const byteColor = channel === 3 && format === 2
    const length = width * dimension
    requirePrefab(spec && dimension === spec[1] && (format === 0 || byteColor), layout)
    const buffer = Buffer.allocUnsafe(count * length)
    const minima = Array(dimension).fill(Infinity)
    const maxima = Array(dimension).fill(-Infinity)
    for (let vertex = 0; vertex < count; vertex++) {
      if ((vertex & 1023) === 0) signal.throwIfAborted()
      const read = start + vertex * stride + offset
      const write = vertex * length
      if (byteColor) {
        raw.copy(buffer, write, read, read + length)
        continue
      }
      for (let axis = 0; axis < dimension; axis++) {
        let value = raw.readFloatLE(read + axis * 4)
        requirePrefab(Number.isFinite(value) && Math.abs(value) <= coordinateLimit, layout)
        if (channel <= 2 && axis === 0) value = -value
        if (channel >= 4 && axis === 1) value = 1 - value
        buffer.writeFloatLE(value, write + axis * 4)
        minima[axis] = Math.min(minima[axis], value)
        maxima[axis] = Math.max(maxima[axis], value)
      }
      if (channel === 1 || channel === 2) {
        const magnitude = Math.hypot(...[0, 1, 2].map(axis => buffer.readFloatLE(write + axis * 4)))
        requirePrefab(Math.abs(magnitude - 1) <= 0.005 &&
          (channel !== 2 || Math.abs(buffer.readFloatLE(write + 12)) === 1), layout)
      }
    }
    result.set(spec[0], { buffer, count, componentType: byteColor ? 5121 : 5126, type: 'VEC' + dimension,
      ...(byteColor && { normalized: true }), ...(channel === 0 && { min: minima, max: maxima }) })
  }
  return result
}

function readSubmeshes(body, count, signal) {
  const raw = hex(unityField(body, 'm_IndexBuffer'))
  const format = unityField(body, 'm_IndexFormat')
  requirePrefab(raw && ['0', '1'].includes(format), layout)
  const size = format === '0' ? 2 : 4
  requirePrefab(raw.length % size === 0, layout)
  const section = unityCollection(body, 'm_SubMeshes')
  const ranges = section.split(/^  - serializedVersion: 2[ \t]*\r?\n/gm).slice(1)
  requirePrefab(ranges.length > 0 && ranges.length <= 64 && ranges.length === [...section.matchAll(/^  - /gm)].length, layout)
  const covered = []
  return ranges.map(text => {
    const section = text.replace(/^  /gm, '')
    signal.throwIfAborted()
    const first = integer(unityField(section, 'firstByte'))
    const elements = integer(unityField(section, 'indexCount'))
    const base = integer(unityField(section, 'baseVertex'))
    const firstVertex = integer(unityField(section, 'firstVertex'))
    const vertexCount = integer(unityField(section, 'vertexCount'))
    const end = first + elements * size
    requirePrefab(unityField(section, 'topology') === '0' && first % size === 0 && elements > 0 &&
      elements <= 900_000 && elements % 3 === 0 && base >= 0 && firstVertex >= 0 && vertexCount > 0 &&
      firstVertex + vertexCount <= count && end <= raw.length && !covered.some(([a, b]) => first < b && end > a), layout)
    covered.push([first, end])
    const buffer = Buffer.allocUnsafe(elements * 4)
    for (let index = 0; index < elements; index += 3) {
      if ((index & 1023) === 0) signal.throwIfAborted()
      for (const [from, to] of [[0, 0], [1, 2], [2, 1]]) {
        const offset = first + (index + from) * size
        const value = (size === 2 ? raw.readUInt16LE(offset) : raw.readUInt32LE(offset)) + base
        requirePrefab(value < count && value >= firstVertex && value < firstVertex + vertexCount, layout)
        buffer.writeUInt32LE(value, (index + to) * 4)
      }
    }
    return { buffer, count: elements, componentType: 5125, type: 'SCALAR' }
  })
}

export function readTextMesh(text, id, signal, { skinned = false } = {}) {
  const asset = objectDocuments(text).get(id)
  const body = asset?.body ?? ''
  requirePrefab(asset?.type === '43' && /^Mesh:[ \t]*\r?$/m.test(body) &&
    ['10', '11', '12'].includes(unityField(body, 'serializedVersion')) &&
    unityField(body, 'm_MeshCompression') === '0' &&
    !/^    m_Data: \S/m.test(unityCollection(body, 'm_VariableBoneCountWeights')) &&
    ![...unityCollection(body, 'm_Shapes').matchAll(/^    (?:vertices|shapes|channels|fullWeights):([^\r\n]*)/gm)]
      .some(([, value]) => value.trim() !== '[]') &&
    !/^    (?:size: [1-9]|path: \S)/m.test(unityCollection(body, 'm_StreamData')) &&
    !/^    m_NumLevels: (?!1\r?$)\d+/m.test(unityCollection(body, 'm_MeshLodInfo')), layout)
  const vertexLayout = readVertexLayout(body)
  const channels = readAttributes(vertexLayout, signal)
  const bindPose = unityField(body, 'm_BindPose')
  requirePrefab(skinned ? bindPose === '' : bindPose === '[]' &&
    !vertexLayout.channels.has(12) && !vertexLayout.channels.has(13), skinned ? skinLayout : layout)
  const skin = skinned && readTextSkin(body, vertexLayout, signal)
  if (skin) for (const [name, attribute] of skin.attributes) channels.set(name, attribute)
  return { name: unquote(unityField(body, 'm_Name') ?? '').slice(0, 180), channels,
    submeshes: readSubmeshes(body, channels.get('POSITION').count, signal),
    ...(skin && { inverseBindMatrices: skin.inverseBindMatrices }) }
}
