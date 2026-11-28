export const detailPixelLimit = 4 * 1024 ** 2
export const unitTransform = { scale: [1, 1], offset: [0, 0] }
const axes = ['width', 'height']
const wraps = ['wrapU', 'wrapV']
const maxSide = 4096

export function composeDetailTransform(base, detail) {
  return {
    scale: base.scale.map((value, axis) => value * detail.scale[axis]),
    offset: base.offset.map((value, axis) => value * detail.scale[axis] + detail.offset[axis]),
  }
}

export function relativeDetailTransform(base, detail) {
  if (base.scale.some((value, axis) => value === 0 &&
      (detail.scale[axis] !== 0 || base.offset[axis] !== detail.offset[axis]))) return null
  const scale = detail.scale.map((value, axis) => base.scale[axis] === 0 ? 1 : value / base.scale[axis])
  return { scale, offset: detail.offset.map((value, axis) => value - base.offset[axis] * scale[axis]) }
}

function commonGrid(first, second) {
  let a = first
  let b = second
  while (b) [a, b] = [b, a % b]
  return first / a * second
}

function axisGrid(layer, axis) {
  const size = layer.texture[axes[axis]]
  const scale = layer.relative.scale[axis]
  const offset = layer.relative.offset[axis]
  if (scale === 1 && offset === 0) return size
  // A baked repeating tile can reproduce integer periods with aligned texel edges.
  if (layer.texture.sampler[wraps[axis]] !== 0 || !Number.isInteger(scale) || !scale ||
      !Number.isSafeInteger(offset * size)) return 0
  return size * Math.abs(scale)
}

export function planDetailGrid(layers, issues) {
  const reference = layers[0].texture
  const fields = ['filter', 'wrapU', 'wrapV', 'mipmaps', 'anisotropy']
  const sampler = reference.sampler
  if (!sampler || sampler.wrapU > 2 || sampler.wrapV > 2 ||
      layers.some(({ texture }) => fields.some(field => texture.sampler?.[field] !== sampler[field]))) {
    issues.add('detail-sampling-unsupported')
    return null
  }
  const dimensions = [1, 1]
  for (const layer of layers) {
    for (let axis = 0; axis < dimensions.length; axis++) {
      const cells = axisGrid(layer, axis)
      if (!cells) {
        issues.add('detail-sampling-unsupported')
        return null
      }
      if (cells > maxSide || (dimensions[axis] = commonGrid(dimensions[axis], cells)) > maxSide) {
        issues.add('texture-budget')
        return null
      }
    }
  }
  const [width, height] = dimensions
  if (width * height > detailPixelLimit) {
    issues.add('texture-budget')
    return null
  }
  return { ...reference, width, height }
}

function indexFor(index, size, wrap) {
  if (wrap === 1) return Math.max(0, Math.min(size - 1, index))
  const period = wrap === 2 ? size * 2 : size
  const wrapped = ((index % period) + period) % period
  return wrapped < size ? wrapped : period - wrapped - 1
}

function sampleAxis(length, size, scale, offset, wrap, filtered) {
  return Array.from({ length }, (_, index) => {
    const sample = (((index + .5) / length) * scale + offset) * size
    const first = Math.floor(sample - (filtered ? .5 : 0))
    const weight = filtered ? sample - .5 - first : 0
    return [indexFor(first, size, wrap), indexFor(first + 1, size, wrap), weight]
  })
}

const normalized = value => value / 255

export function detailSampler(layer, grid) {
  const { image, texture, relative } = layer
  const { width, height, channels, rowBytes, rows } = image
  const { wrapU, wrapV, filter } = texture.sampler
  const filtered = filter !== 0
  const [sx, sy] = relative.scale
  const [ox, oy] = relative.offset
  const columns = sampleAxis(grid.width, width, sx, ox, wrapU, filtered)
  const lines = sampleAxis(grid.height, height, sy, 1 - sy - oy, wrapV, filtered)
  return (x, y, channel, decode = normalized) => {
    const [left, right, horizontal] = columns[x]
    const [top, bottom, vertical] = lines[y]
    const start = channel + 1
    const first = decode(rows[top * rowBytes + left * channels + start])
    if (!filtered) return first
    const upper = first * (1 - horizontal) + decode(rows[top * rowBytes + right * channels + start]) * horizontal
    const lower = decode(rows[bottom * rowBytes + left * channels + start]) * (1 - horizontal) +
      decode(rows[bottom * rowBytes + right * channels + start]) * horizontal
    return upper * (1 - vertical) + lower * vertical
  }
}
