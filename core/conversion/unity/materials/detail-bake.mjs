import { readPngRgb } from '../../../files/png-rgb.mjs'
import { detailPixelLimit, planDetailGrid, unitTransform } from './detail-sampling.mjs'

export function detailLayer(base, issues, signal) {
  if (!base) return null
  const { texture } = base
  if (texture.width * texture.height > detailPixelLimit) {
    issues.add('texture-budget')
    return null
  }
  const image = base.image ?? readPngRgb(base.bytes, signal)
  if (image?.channels !== 4 || image.width !== texture.width || image.height !== texture.height) {
    issues.add('texture-image-unavailable')
    return null
  }
  return { texture, image, relative: unitTransform }
}

export function detailBaker({ profile, mask, baseUv = 0, detailUv = 0, baseTransform, detailTransform, relative, add, issues, channels }) {
  return (channel, detailChannel, primary, source, variant, pixels) => {
    const standalone = !primary && !mask
    if (!standalone && (baseUv !== detailUv || !relative)) {
      issues.add('detail-sampling-unsupported')
      return null
    }
    const detail = { ...source, relative: standalone ? unitTransform : relative }
    const grid = planDetailGrid([primary, mask, detail].filter(Boolean), issues)
    if (!grid) return null
    const layout = standalone ? detailTransform : baseTransform
    const gltfOffset = [layout.offset[0], 1 - layout.scale[1] - layout.offset[1]]
    if ([...layout.scale, ...gltfOffset].some(value => !Number.isFinite(value) || Math.abs(value) > 3.402823466e38)) {
      issues.add('detail-sampling-unsupported')
      return null
    }
    const key = profile + '-detail:' + JSON.stringify([channel, primary?.texture.id, mask?.texture.id, detail.texture.id,
      detail.relative.scale, detail.relative.offset, variant])
    const map = add(key, () => pixels(grid, detail), grid, channel, layout, standalone ? detailUv : baseUv)
    if (map) {
      channels.push(detailChannel)
      if (grid.sampler.filter || grid.sampler.mipmaps) issues.add('detail-filtering-approximation')
    }
    return map
  }
}
