import { readGltfBuffer } from './gltf-document.mjs'
import { IndexInputError } from '../../index/index-errors.mjs'

const inputLimit = 96 * 1024 ** 2
const sizes = { 5121: 1, 5123: 2, 5126: 4 }

export const unsupportedSkin = () => new IndexInputError(
  'Не удалось подготовить дополнительные веса костей glTF для Defold.', { code: 'defold-skin-layout' })

export function skinAccessorReader(source, signal) {
  const { document } = source
  let remaining = inputLimit

  return async (index, count, joints) => {
    signal.throwIfAborted()
    const accessor = document.accessors?.[index]
    const view = document.bufferViews?.[accessor?.bufferView]
    const type = accessor?.componentType
    const width = sizes[type]
    if (!view || view.extensions?.EXT_meshopt_compression || !width || accessor.type !== 'VEC4' ||
        accessor.count !== count || accessor.sparse || (joints ? type === 5126 || accessor.normalized :
          type === 5126 ? accessor.normalized : accessor.normalized !== true)) throw unsupportedSkin()
    const start = view.byteOffset ?? 0
    const at = accessor.byteOffset ?? 0
    const stride = view.byteStride ?? width * 4
    const length = (count - 1) * stride + width * 4
    if (![view.buffer, start, at, stride, length, view.byteLength].every(Number.isSafeInteger) ||
        view.buffer < 0 || start < 0 || at < 0 || stride < width * 4 ||
        stride > 252 || stride % width || (start + at) % width ||
        at + length > view.byteLength || length > remaining) throw unsupportedSkin()
    remaining -= length
    const data = await readGltfBuffer(source, view.buffer, start + at, length)
    if (!data) throw unsupportedSkin()
    const divisor = joints ? 1 : type === 5121 ? 255 : 65535
    if (type === 5121) return (i, j) => data[i * stride + j] / divisor
    if (type === 5123) return (i, j) => data.readUInt16LE(i * stride + j * 2) / divisor
    return (i, j) => data.readFloatLE(i * stride + j * 4)
  }
}
