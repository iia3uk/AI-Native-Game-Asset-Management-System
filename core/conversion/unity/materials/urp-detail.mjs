import { readPngRgb } from '../../../files/png-rgb.mjs'
import { decodedAlpha, packedNormal } from './bundle-texture-binding.mjs'
import { detailColorPixels, detailNormalPixels } from './detail-pixels.mjs'
import { composeDetailTransform, detailPixelLimit, planDetailGrid, unitTransform } from './detail-sampling.mjs'

const colorSpaces = ['srgb', 'linear']
const normalizedColor = new Set([...decodedAlpha, 'dxt1'])

export async function prepareUrpDetail(material, active, { load, slots, add, issues, channels, transform, signal }) {
  const scaled = active.has('_DETAIL_SCALED')
  const authoredScale = material.numbers._DetailAlbedoMapScale ?? 1
  if ((scaled && active.has('_DETAIL_MULX2')) || (!scaled && authoredScale !== 1) ||
      !['_DetailAlbedoMap', '_DetailNormalMap'].some(slot => slots.has(slot))) {
    issues.add('detail-keywords-unsupported')
    return null
  }
  const mask = slots.has('_DetailMask') ? await load('_DetailMask', colorSpaces, normalizedColor, true, true, 0, detailPixelLimit) : null
  if (slots.has('_DetailMask') && !mask) return null
  if (mask) mask.relative = unitTransform
  const relative = material.detailTransform ?? slots.get('_DetailAlbedoMap') ?? unitTransform
  const baseTransform = transform ?? unitTransform
  const normalScale = material.numbers._DetailNormalMapScale ?? 1
  return {
    normal: slots.has('_DetailNormalMap'),
    async color(base, tint, stripAlpha) {
      const source = await load('_DetailAlbedoMap', colorSpaces, normalizedColor, true, false, 0, detailPixelLimit)
      if (!source || (!base && slots.has('_BaseMap'))) return null
      const primary = primaryLayer(base)
      if (base && !primary) return null
      const variant = [authoredScale, tint.slice(0, 3), stripAlpha]
      return bake('baseColor', 'detailColor', primary, source, variant,
        (grid, detail) => detailColorPixels(grid, primary, detail, mask, authoredScale, tint, stripAlpha, issues, signal))
    },
    async normalMap(base, scale, required) {
      if (required && !base) return null
      const source = await load('_DetailNormalMap', 'linear', packedNormal, true, true, 0, detailPixelLimit)
      const primary = primaryLayer(base)
      if (!source || (base && !primary)) return null
      return bake('normal', 'detailNormal', primary, source, [scale, normalScale],
        (grid, detail) => detailNormalPixels(grid, primary, detail, mask, scale, normalScale, signal))
    },
  }

  function primaryLayer(base) {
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

  function bake(channel, detailChannel, primary, source, variant, pixels) {
    const bakedInDetailSpace = !primary && !mask
    const detail = { ...source, relative: bakedInDetailSpace ? unitTransform : relative }
    const layers = [primary, mask, detail].filter(Boolean)
    const grid = planDetailGrid(layers, issues)
    if (!grid) return null
    const layout = bakedInDetailSpace ? composeDetailTransform(baseTransform, relative) : baseTransform
    if ([...layout.scale, ...layout.offset].some(value => Math.abs(value) > 3.402823466e38)) {
      issues.add('detail-sampling-unsupported')
      return null
    }
    const key = 'urp-detail:' + JSON.stringify([channel, primary?.texture.id, mask?.texture.id, detail.texture.id,
      detail.relative.scale, detail.relative.offset, variant])
    const map = add(key, () => pixels(grid, detail), grid, channel, layout)
    if (map) {
      channels.push(detailChannel)
      if (grid.sampler.filter || grid.sampler.mipmaps) issues.add('detail-filtering-approximation')
    }
    return map
  }
}
