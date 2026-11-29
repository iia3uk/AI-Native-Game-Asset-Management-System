import { Vector3 } from 'three'
import { readGltfBuffer } from './gltf-document.mjs'
import { geometryFor, perpendicularTangent, repairedTangents, unitTangent } from './gltf-geometry.mjs'

const maximumBytes = 64 * 1024 ** 2
const widths = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }
const dimensions = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }

function accessorReader(source) {
  let budget = maximumBytes
  const { document } = source
  return async (index, type, supported) => {
    const accessor = document.accessors?.[index]
    const view = document.bufferViews?.[accessor?.bufferView]
    if (!accessor || !view || accessor.type !== type || !supported.includes(accessor.componentType) ||
        accessor.normalized || accessor.sparse || view.extensions?.EXT_meshopt_compression) return null
    const { componentType, count } = accessor
    const width = widths[componentType]
    const channels = dimensions[type]
    const size = width * channels
    const base = view.byteOffset ?? 0
    const offset = accessor.byteOffset ?? 0
    const stride = view.byteStride ?? size
    const length = (count - 1) * stride + size
    if (![count, base, offset, stride, length, view.byteLength].every(Number.isSafeInteger) || count < 1 ||
        base < 0 || offset < 0 || stride < size || stride > 252 || stride % width || (base + offset) % width ||
        offset + length > view.byteLength || length > budget) return null
    const data = await readGltfBuffer(source, view.buffer, base + offset, length)
    if (!data) return null
    budget -= length
    const floating = componentType === 5126
    const out = floating ? new Float32Array(count * channels) : new Uint32Array(count * channels)
    for (let vertex = 0; vertex < count; vertex++) {
      for (let channel = 0; channel < channels; channel++) {
        const at = vertex * stride + channel * width
        out[vertex * channels + channel] = floating ? data.readFloatLE(at) : data.readUIntLE(at, width)
      }
    }
    return out
  }
}

export async function prepareDefoldTangents(source, append, signal) {
  const read = accessorReader(source)
  const normal = new Vector3()
  const tangent = new Vector3()
  let primitives = 0
  let vertices = 0
  for (const mesh of source.document.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      signal.throwIfAborted()
      const { attributes } = primitive
      if (attributes?.TANGENT === undefined) continue
      const original = await read(attributes.TANGENT, 'VEC4', [5126])
      if (!original || original.every((_, i) => i % 4 !== 0 || unitTangent(original, i))) continue
      const count = original.length / 4
      const normals = await read(attributes.NORMAL, 'VEC3', [5126])
      const positions = await read(attributes.POSITION, 'VEC3', [5126])
      const geometry = normals?.length === count * 3 && normals.every(Number.isFinite) &&
        positions?.length === count * 3 && positions.every(Number.isFinite) && await geometryFor(read, primitive, positions)
      let generated
      if (geometry) {
        try { generated = await repairedTangents(read, geometry, attributes, normals, original, count) }
        finally { geometry.dispose() }
      }
      const bytes = Buffer.allocUnsafe(original.length * 4)
      for (let i = 0; i < original.length; i += 4) {
        if (unitTangent(original, i)) {
          for (let part = 0; part < 4; part++) bytes.writeFloatLE(original[i + part], (i + part) * 4)
          continue
        }
        vertices++
        const fromUV = generated && unitTangent(generated, i)
        if (fromUV) {
          tangent.fromArray(generated, i)
        } else {
          const offset = i / 4 * 3
          normal.set(0, 1, 0)
          if (normals?.length === count * 3) {
            normal.fromArray(normals, offset)
            if (!Number.isFinite(normal.lengthSq())) normal.set(0, 1, 0)
          }
          perpendicularTangent(normal, tangent)
        }
        const sign = Math.sign(fromUV ? generated[i + 3] : original[i + 3]) === -1 ? -1 : 1
        bytes.writeFloatLE(tangent.x, i * 4)
        bytes.writeFloatLE(tangent.y, (i + 1) * 4)
        bytes.writeFloatLE(tangent.z, (i + 2) * 4)
        bytes.writeFloatLE(sign, (i + 3) * 4)
      }
      attributes.TANGENT = append({ bytes, componentType: 5126, type: 'VEC4', count }, 34962)
      primitives++
    }
  }
  return primitives ? { primitives, vertices } : null
}
