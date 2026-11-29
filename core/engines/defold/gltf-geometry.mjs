import { readFile } from 'node:fs/promises'
import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { dependencyLocation } from '../../analysis/asset-analysis.mjs'
import { fileInfo } from '../../files/asset-files.mjs'

const bufferLimit = 32 * 1024 ** 2
const elementLimit = 6_000_000
const types = new Map([
  [5121, [1, (bytes, offset) => bytes.readUInt8(offset)]],
  [5123, [2, (bytes, offset) => bytes.readUInt16LE(offset)]],
  [5125, [4, (bytes, offset) => bytes.readUInt32LE(offset)]],
  [5126, [4, (bytes, offset) => bytes.readFloatLE(offset)]],
])
const dimensions = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }

function legacyAccessors(root, entry, document) {
  let bytes
  let remaining = elementLimit
  const values = new Map()
  async function binary() {
    const buffer = document.buffers?.[0]
    if (!buffer || !Number.isSafeInteger(buffer.byteLength) || buffer.byteLength > bufferLimit) return null
    const link = dependencyLocation(entry.entry, buffer.uri, { uri: true })
    const file = link.path && entry.files.includes(link.path) && await fileInfo(root, link.path)
    if (!file || file.info.size !== buffer.byteLength) return null
    const data = await readFile(file.path)
    return data.length === buffer.byteLength ? data : null
  }
  return async (index, type, components) => {
    const accessor = document.accessors?.[index]
    if (accessor?.type !== type || accessor.sparse || accessor.normalized || !components.includes(accessor.componentType)) return null
    const view = document.bufferViews?.[accessor.bufferView]
    if (view?.buffer !== 0) return null
    if (values.has(index)) return values.get(index)
    const [width, read] = types.get(accessor.componentType)
    const count = accessor.count
    const size = dimensions[type]
    const elementSize = size * width
    const start = view.byteOffset ?? 0
    const offset = accessor.byteOffset ?? 0
    const stride = view.byteStride ?? elementSize
    if (![count, start, offset, stride, view.byteLength].every(Number.isSafeInteger) ||
        count < 1 || start < 0 || offset < 0 || stride < elementSize ||
        offset + (count - 1) * stride + elementSize > view.byteLength || count * size > remaining) return null
    bytes ??= await binary()
    if (!bytes || start + view.byteLength > bytes.length) return null
    const result = accessor.componentType === 5126 ? new Float32Array(count * size) : new Uint32Array(count * size)
    remaining -= result.length
    for (let i = 0; i < count; i++) {
      for (let part = 0; part < size; part++) result[i * size + part] = read(bytes, start + offset + i * stride + part * width)
    }
    if (!result.every(Number.isFinite)) return null
    values.set(index, result)
    return result
  }
}

export function positionBounds(positions) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < positions.length; i++) {
    const axis = i % 3
    min[axis] = Math.min(min[axis], positions[i])
    max[axis] = Math.max(max[axis], positions[i])
  }
  return { min, max }
}

export function unitVector(data, i) {
  return Math.abs(Math.hypot(data[i], data[i + 1], data[i + 2]) - 1) <= 0.0001
}

export function unitTangent(data, i) {
  return unitVector(data, i) && Math.abs(data[i + 3]) === 1
}

export async function geometryFor(read, primitive, positions) {
  if (primitive.mode !== undefined && primitive.mode !== 4) return null
  const count = positions.length / 3
  const indices = primitive.indices === undefined ? Uint32Array.from({ length: count }, (_, index) => index) :
    await read(primitive.indices, 'SCALAR', [5121, 5123, 5125])
  if (!indices || indices.length % 3 || indices.some(index => index >= count)) return null
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setIndex(new BufferAttribute(indices, 1))
  return geometry
}

export function repairedNormals(geometry, original) {
  if (!original || original.length !== geometry.getAttribute('position').array.length ||
      original.every((_, index) => index % 3 !== 0 || unitVector(original, index))) return null
  const result = original.slice()
  geometry.computeVertexNormals()
  const fallback = geometry.getAttribute('normal').array
  const vector = new Vector3()
  for (let i = 0; i < result.length; i += 3) {
    if (unitVector(result, i)) continue
    vector.fromArray(result, i)
    if (!vector.lengthSq() || !Number.isFinite(vector.lengthSq())) vector.fromArray(fallback, i)
    if (!vector.lengthSq()) vector.set(0, 1, 0)
    vector.normalize().toArray(result, i)
  }
  return result
}

export async function repairedTangents(read, geometry, attributes, normals, existing, count) {
  if (existing && existing.length === count * 4 &&
      existing.every((_, index) => index % 4 !== 0 || unitTangent(existing, index))) return null
  const uv = await read(attributes.TEXCOORD_0, 'VEC2', [5126])
  if (!normals || !uv || normals.length !== count * 3 || uv.length !== count * 2) return null
  geometry.setAttribute('normal', new BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new BufferAttribute(uv, 2))
  geometry.computeTangents()
  const data = geometry.getAttribute('tangent').array
  const normal = new Vector3()
  const tangent = new Vector3()
  for (let i = 0; i < data.length; i += 4) {
    if (unitTangent(data, i)) continue
    perpendicularTangent(normal.fromArray(normals, i / 4 * 3), tangent)
    data.set([tangent.x, tangent.y, tangent.z, 1], i)
  }
  return data
}

export function perpendicularTangent(normal, tangent) {
  if (!normal.lengthSq()) normal.set(0, 1, 0)
  normal.normalize()
  tangent.set(Math.abs(normal.x) < 0.9 ? 1 : 0, Math.abs(normal.x) < 0.9 ? 0 : 1, 0)
  return tangent.addScaledVector(normal, -tangent.dot(normal)).normalize()
}

export async function restoreLegacyGeometry(root, entry, document) {
  const read = legacyAccessors(root, entry, document)
  const products = []
  const normalSlots = new Set(entry.unrealMaterials.filter(binding => binding.normal).map(binding => binding.ordinal))
  let remaining = elementLimit
  repair: for (const mesh of document.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      const { attributes } = primitive
      if (!attributes) continue
      const positions = await read(attributes.POSITION, 'VEC3', [5126])
      if (!positions) continue
      remaining -= positions.length
      if (remaining < 0) break repair
      Object.assign(document.accessors[attributes.POSITION], positionBounds(positions))
      const geometry = await geometryFor(read, primitive, positions)
      if (!geometry) continue
      try {
        const normal = await read(attributes.NORMAL, 'VEC3', [5126])
        const normals = repairedNormals(geometry, normal)
        if (normals) products.push({ attributes, key: 'NORMAL', data: normals, size: 3 })
        if (attributes.TANGENT === undefined && !normalSlots.has(primitive.material) &&
            !document.materials?.[primitive.material]?.normalTexture) continue
        const existing = await read(attributes.TANGENT, 'VEC4', [5126])
        const tangents = await repairedTangents(read, geometry, attributes, normals ?? normal,
          normals ? null : existing, positions.length / 3)
        if (tangents) products.push({ attributes, key: 'TANGENT', data: tangents, size: 4 })
      } finally {
        geometry.dispose()
      }
    }
  }
  return products
}
