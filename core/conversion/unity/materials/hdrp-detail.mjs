import { decodedAlpha } from './bundle-texture-binding.mjs'
import { detailBaker, detailLayer } from './detail-bake.mjs'
import { hdrpDetailColor, hdrpDetailNormal, hdrpDetailRoughness } from './hdrp-detail-pixels.mjs'
import { hdrpDetailUv } from './hdrp-lit.mjs'
import { composeDetailTransform, detailPixelLimit, relativeDetailTransform, unitTransform } from './detail-sampling.mjs'

export async function prepareHdrpDetail(material, active, { load, slots, mask, uv, transform, add, issues, channels, signal }) {
  const detailUv = hdrpDetailUv(material, active)
  if (detailUv === null || active.has('_PIXEL_DISPLACEMENT')) {
    issues.add('detail-sampling-unsupported')
    return null
  }
  const maskLayer = detailLayer(mask, issues, signal)
  if (active.has('_MASKMAP') && !maskLayer) return null
  const detail = await load('_DetailMap', 'linear', decodedAlpha, true, true, detailUv, detailPixelLimit)
  if (!detail) return null
  const { numbers } = material
  const baseTransform = transform ?? unitTransform
  const saved = material.detailTransform ?? slots.get('_DetailMap') ?? unitTransform
  const detailTransform = (numbers._LinkDetailsWithBase ?? 1) > 0 ? composeDetailTransform(saved, baseTransform) : saved
  const relative = relativeDetailTransform(baseTransform, detailTransform)
  const bake = detailBaker({ profile: 'hdrp', mask: maskLayer, baseUv: uv, detailUv,
    baseTransform, detailTransform, relative, add, issues, channels })
  const colorScale = numbers._DetailAlbedoScale ?? 1
  const roughnessScale = numbers._DetailSmoothnessScale ?? 1
  const normalScale = numbers._DetailNormalScale ?? 1
  return {
    normal: normalScale !== 0,
    color(base, tint, alphaRange, remapAlpha) {
      if (!colorScale || (!base && slots.has('_BaseColorMap'))) return null
      const primary = detailLayer(base, issues, signal)
      if (base && !primary) return null
      const options = { tint, scale: colorScale, alphaRange, remapAlpha }
      return bake('baseColor', 'detailColor', primary, detail, options,
        (grid, layer) => hdrpDetailColor(grid, primary, layer, maskLayer, options, signal))
    },
    roughness(ranges, smoothness, specular) {
      if (!roughnessScale) return null
      const options = { ranges, smoothness, scale: roughnessScale }
      const role = specular || !maskLayer ? 'roughness' : 'metallicRoughness'
      return bake(role, 'detailRoughness', null, detail, options,
        (grid, layer) => hdrpDetailRoughness(grid, layer, maskLayer, options, signal))
    },
    normalMap(base, baseScale, required) {
      if (required && !base) return null
      if (detailUv !== 0 || (base && uv !== 0)) {
        issues.add('detail-normal-basis-unsupported')
        return null
      }
      const primary = detailLayer(base, issues, signal)
      if (base && !primary) return null
      return bake('normal', 'detailNormal', primary, detail, [baseScale, normalScale],
        (grid, layer) => hdrpDetailNormal(grid, primary, layer, maskLayer, baseScale, normalScale, signal))
    },
  }
}
