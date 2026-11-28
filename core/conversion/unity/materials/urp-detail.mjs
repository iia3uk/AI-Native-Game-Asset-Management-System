import { decodedAlpha, packedNormal } from './bundle-texture-binding.mjs'
import { detailBaker, detailLayer } from './detail-bake.mjs'
import { detailColorPixels, detailNormalPixels } from './detail-pixels.mjs'
import { composeDetailTransform, detailPixelLimit, unitTransform } from './detail-sampling.mjs'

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
  const bake = detailBaker({ profile: 'urp', mask, baseTransform, relative,
    detailTransform: composeDetailTransform(baseTransform, relative), add, issues, channels })
  return {
    normal: slots.has('_DetailNormalMap'),
    async color(base, tint, stripAlpha) {
      const source = await load('_DetailAlbedoMap', colorSpaces, normalizedColor, true, false, 0, detailPixelLimit)
      if (!source || (!base && slots.has('_BaseMap'))) return null
      const primary = detailLayer(base, issues, signal)
      if (base && !primary) return null
      const options = { scale: authoredScale, tint: tint.slice(0, 3), stripAlpha }
      return bake('baseColor', 'detailColor', primary, source, options,
        (grid, detail) => detailColorPixels(grid, primary, detail, mask, options, issues, signal))
    },
    async normalMap(base, scale, required) {
      if (required && !base) return null
      const source = await load('_DetailNormalMap', 'linear', packedNormal, true, true, 0, detailPixelLimit)
      const primary = detailLayer(base, issues, signal)
      if (!source || (base && !primary)) return null
      return bake('normal', 'detailNormal', primary, source, [scale, normalScale],
        (grid, detail) => detailNormalPixels(grid, primary, detail, mask, { baseScale: scale, detailScale: normalScale }, signal))
    },
  }

}
