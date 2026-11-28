import { byte, detailImage, fromSrgb, toSrgb } from './detail-pixels.mjs'
import { detailSampler } from './detail-sampling.mjs'
import { remapped } from './hdrp-pixels.mjs'
import { unit } from './standard-slots.mjs'

const mix = (a, b, weight) => a + (b - a) * weight
const minSlopeZSquared = .0078125

export function hdrpDetailColor(grid, primary, detail, mask, { tint, scale, alphaRange, remapAlpha }, signal) {
  const base = primary && detailSampler(primary, grid)
  const sample = detailSampler(detail, grid)
  const coverage = mask && detailSampler(mask, grid)
  return detailImage(grid, 4, { alpha: true, srgb: true }, signal, (out, at, x, y) => {
    const layer = sample(x, y, 0) * 2 - 1
    const speed = unit(Math.abs(layer) * scale) ** 2
    const destination = Number(layer >= 0)
    const weight = coverage ? coverage(x, y, 2) : 1
    for (let channel = 0; channel < 3; channel++) {
      const rgb = tint[channel] * (base ? base(x, y, channel, fromSrgb) : 1)
      const overlay = mix(Math.sqrt(rgb), destination, speed) ** 2
      out[at + channel] = byte(toSrgb(mix(rgb, unit(overlay), weight)))
    }
    const alpha = base ? base(x, y, 3) : 1
    out[at + 3] = byte(remapAlpha ? remapped(alpha * tint[3], alphaRange) : alpha)
  })
}

export function hdrpDetailRoughness(grid, detail, mask, { ranges, smoothness, scale }, signal) {
  const sample = detailSampler(detail, grid)
  const coverage = mask && detailSampler(mask, grid)
  return detailImage(grid, 3, { linear: true }, signal, (out, at, x, y) => {
    const layer = sample(x, y, 2) * 2 - 1
    const base = coverage ? remapped(coverage(x, y, 3), ranges.smoothness) : smoothness
    const weight = coverage ? coverage(x, y, 2) : 1
    const speed = unit(Math.abs(layer) * scale)
    const overlay = mix(base, Number(layer >= 0), speed)
    out[at] = coverage ? byte(remapped(coverage(x, y, 1), ranges.occlusion)) : 255
    out[at + 1] = byte(1 - mix(base, unit(overlay), weight))
    out[at + 2] = coverage ? byte(remapped(coverage(x, y, 0), ranges.metallic)) : 255
  })
}

function slopes(result, sample, x, y, scale, packedDetail) {
  const nx = 2 * (packedDetail ? 1 : sample(x, y, 0)) * sample(x, y, 3) - 1
  const ny = 2 * sample(x, y, 1) - 1
  const slope = scale / Math.sqrt(Math.max(minSlopeZSquared, 1 - nx * nx - ny * ny))
  result[0] = nx * slope
  result[1] = ny * slope
}

export function hdrpDetailNormal(grid, primary, detail, mask, baseScale, scale, signal) {
  const base = primary && detailSampler(primary, grid)
  const sample = detailSampler(detail, grid)
  const coverage = mask && detailSampler(mask, grid)
  const baseSlope = new Float64Array(2)
  const detailSlope = new Float64Array(2)
  return detailImage(grid, 3, { linear: true }, signal, (out, at, x, y) => {
    if (base) slopes(baseSlope, base, x, y, baseScale, false)
    slopes(detailSlope, sample, x, y, scale, true)
    const weight = coverage ? coverage(x, y, 2) : 1
    const nx = baseSlope[0] + weight * detailSlope[0]
    const ny = baseSlope[1] + weight * detailSlope[1]
    const length = Math.hypot(nx, ny, 1)
    out[at] = byte(.5 + .5 * nx / length)
    out[at + 1] = byte(.5 - .5 * ny / length)
    out[at + 2] = byte(.5 + .5 / length)
  })
}
