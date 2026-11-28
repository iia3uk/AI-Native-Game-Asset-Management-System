export function animationAccessor({ document, data }, index) {
  const item = document.accessors?.[index]
  const view = document.bufferViews?.[item?.bufferView]
  const dimension = { SCALAR: 1, VEC3: 3, VEC4: 4 }[item?.type]
  const length = 4 * dimension * item?.count
  const relative = item?.byteOffset ?? 0
  const offset = (view?.byteOffset ?? 0) + relative
  if (view?.buffer !== 0 || view.byteStride !== undefined || item.sparse || item.componentType !== 5126 ||
      !Number.isInteger(length) || length < 1 || length > view.byteLength - relative ||
      !Number.isInteger(relative) || relative < 0 || !Number.isInteger(offset) || offset < 0 ||
      offset + length > data.length) return null
  return { item, dimension, bytes: data.subarray(offset, offset + length) }
}
