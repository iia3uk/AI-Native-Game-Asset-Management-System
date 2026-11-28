import { encodePngScanlines } from '../../../files/png.mjs'
import { linearColor } from './bundle-texture-binding.mjs'
import { detailSampler } from './detail-sampling.mjs'
import { unit } from './standard-slots.mjs'

export const byte = value => Math.round(unit(value) * 255)
const linear = Float64Array.from({ length: 256 }, (_, value) => linearColor(value / 255))
export const fromSrgb = value => linear[value]
export const toSrgb = value => value <= .0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - .055
const normalized = value => value / 255

export function detailImage(grid, channels, options, signal, sample) {
  const { width, height } = grid
  const stride = width * channels + 1
  const rows = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    signal?.throwIfAborted()
    for (let x = 0, offset = y * stride + 1; x < width; x++, offset += channels) sample(rows, offset, x, y)
  }
  return encodePngScanlines(width, height, rows, options)
}

export function detailColorPixels(grid, primary, detail, mask, { scale, tint, stripAlpha, colorDouble = 2 }, issues, signal) {
  const baseSample = primary && detailSampler(primary, grid)
  const sample = detailSampler(detail, grid)
  const maskSample = mask && detailSampler(mask, grid)
  const detailDecode = detail.texture.textureColorSpace === 'srgb' ? fromSrgb : normalized
  const alpha = !stripAlpha
  return detailImage(grid, alpha ? 4 : 3, { alpha, srgb: true }, signal, (out, at, x, y) => {
    const amount = (maskSample ? maskSample(x, y, 3) : 1) * scale
    for (let channel = 0; channel < 3; channel++) {
      const base = baseSample ? baseSample(x, y, channel, fromSrgb) : 1
      const multiplier = 1 + (colorDouble * sample(x, y, channel, detailDecode) - 1) * amount
      const color = base * tint[channel] * multiplier
      if (color < 0 || color > 1) issues.add('detail-color-clamped')
      out[at + channel] = byte(toSrgb(unit(color)))
    }
    if (alpha) out[at + 3] = baseSample ? byte(baseSample(x, y, 3)) : 255
  })
}

function unpackNormal(target, sample, x, y, scale, scaleBeforeZ) {
  if (!sample) {
    target[0] = target[1] = 0
    target[2] = 1
    return
  }
  const nx = 2 * sample(x, y, 0) * sample(x, y, 3) - 1
  const ny = 2 * sample(x, y, 1) - 1
  target[0] = nx * scale
  target[1] = ny * scale
  const xy = nx * nx + ny * ny
  const z = Math.sqrt(Math.max(0, 1 - (scaleBeforeZ ? xy * scale * scale : xy)))
  target[2] = scaleBeforeZ ? z : Math.max(1e-16, z)
}

function reorientNormal(base, overlay) {
  const length = Math.hypot(overlay[0], overlay[1], overlay[2])
  const bx = -overlay[0] / length
  const by = -overlay[1] / length
  const bz = overlay[2] / length
  const tz = base[2] + 1
  const projection = (base[0] * bx + base[1] * by + tz * bz) / tz
  overlay[0] = base[0] * projection - bx
  overlay[1] = base[1] * projection - by
  overlay[2] = tz * projection - bz
}

export function whiteoutNormal(base, overlay) {
  const x = base[0] + overlay[0]
  const y = base[1] + overlay[1]
  const z = base[2] * overlay[2]
  const length = Math.hypot(x, y, z) || 1
  overlay[0] = x / length
  overlay[1] = y / length
  overlay[2] = z / length
}

export function detailNormalPixels(grid, primary, detail, mask, { baseScale, detailScale, scaleBeforeZ = false, blend = reorientNormal }, signal) {
  const baseSample = primary && detailSampler(primary, grid)
  const sample = detailSampler(detail, grid)
  const maskSample = mask && detailSampler(mask, grid)
  const base = new Float64Array(3)
  const overlay = new Float64Array(3)
  return detailImage(grid, 3, { linear: true }, signal, (out, at, x, y) => {
    unpackNormal(base, baseSample, x, y, baseScale, scaleBeforeZ)
    unpackNormal(overlay, sample, x, y, detailScale, scaleBeforeZ)
    blend(base, overlay)
    const amount = maskSample ? maskSample(x, y, 3) : 1
    const nx = base[0] * (1 - amount) + overlay[0] * amount
    const ny = base[1] * (1 - amount) + overlay[1] * amount
    const nz = base[2] * (1 - amount) + overlay[2] * amount
    const finalLength = Math.hypot(nx, ny, nz) || 1
    out[at] = byte(.5 + .5 * nx / finalLength)
    out[at + 1] = byte(.5 - .5 * ny / finalLength)
    out[at + 2] = byte(.5 + .5 * nz / finalLength)
  })
}
