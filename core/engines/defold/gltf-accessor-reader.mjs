import { readGltfBuffer } from './gltf-document.mjs'

const maximumBytes = 64 * 1024 ** 2
const widths = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }
const dimensions = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }

export function gltfAccessorReader(source) {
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
