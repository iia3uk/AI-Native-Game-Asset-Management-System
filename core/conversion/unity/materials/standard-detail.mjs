import { decodedAlpha, packedNormal } from './bundle-texture-binding.mjs'
import { detailBaker, detailLayer } from './detail-bake.mjs'
import { detailColorPixels, detailNormalPixels, whiteoutNormal } from './detail-pixels.mjs'
import { detailPixelLimit, relativeDetailTransform, unitTransform } from './detail-sampling.mjs'
import { standardDetailUv } from './detail-slots.mjs'

const colorSpaces = ['srgb', 'linear']
const colorFormats = new Set([...decodedAlpha, 'dxt1'])
// Stock UnityStandardInput uses unity_ColorSpaceDouble. The AssetBundle does not record the project setting.
const linearColorDouble = 4.5947938

export async function prepareStandardDetail(material, active, { load, slots, add, issues, channels, transform, signal }) {
  const normal = active.has('_NORMALMAP') && slots.has('_DetailNormalMap')
  if (slots.has('_DetailNormalMap') && !normal) issues.add('detail-normal-keyword-inactive')
  if (active.has('_PARALLAXMAP') || active.has('_DETAIL_SCALED') || !normal && !slots.has('_DetailAlbedoMap')) {
    issues.add('detail-keywords-unsupported')
    return null
  }
  const mask = slots.has('_DetailMask') ? await load('_DetailMask', colorSpaces, colorFormats, true, true, 0, detailPixelLimit) : null
  if (slots.has('_DetailMask') && !mask) return null
  if (mask) mask.relative = unitTransform
  const detailUv = standardDetailUv(material)
  const baseTransform = transform ?? unitTransform
  const detailTransform = material.detailTransform ?? slots.get('_DetailAlbedoMap') ?? unitTransform
  const relative = relativeDetailTransform(baseTransform, detailTransform)
  const bake = detailBaker({ profile: 'standard', mask, detailUv, baseTransform, detailTransform, relative, add, issues, channels })
  const normalScale = material.numbers._DetailNormalMapScale ?? 1
  return {
    normal,
    async color(base, tint, stripAlpha) {
      if (!slots.has('_DetailAlbedoMap') || (!base && slots.has('_MainTex'))) return null
      const source = await load('_DetailAlbedoMap', colorSpaces, colorFormats, true, true, detailUv, detailPixelLimit)
      const primary = detailLayer(base, issues, signal)
      if (!source || (base && !primary)) return null
      const options = { scale: 1, tint: tint.slice(0, 3), stripAlpha, colorDouble: linearColorDouble }
      const result = bake('baseColor', 'detailColor', primary, source, options,
        (grid, detail) => detailColorPixels(grid, primary, detail, mask, options, issues, signal))
      if (result) issues.add('detail-color-space-assumed-linear')
      return result
    },
    async normalMap(base, baseScale, required) {
      if (required && !base) return null
      if (detailUv !== 0) {
        issues.add('detail-normal-basis-unsupported')
        return null
      }
      const source = await load('_DetailNormalMap', 'linear', packedNormal, true, true, detailUv, detailPixelLimit)
      const primary = detailLayer(base, issues, signal)
      if (!source || (base && !primary)) return null
      const options = { baseScale, detailScale: normalScale, scaleBeforeZ: true, blend: whiteoutNormal }
      return bake('normal', 'detailNormal', primary, source, [baseScale, normalScale],
        (grid, detail) => detailNormalPixels(grid, primary, detail, mask, options, signal))
    },
  }
}
