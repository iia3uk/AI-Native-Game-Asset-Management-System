import { bundleTextureBindings, decodedAlpha, linearColor } from './bundle-texture-binding.mjs'
import { hdrpAlpha, remapped } from './hdrp-pixels.mjs'
import { unit } from './standard-slots.mjs'
import { unlitBaseSlot } from './unlit-profile.mjs'

export const unlitExtension = 'KHR_materials_unlit'

export async function unlitPreview(source, primitive, surface, context) {
  const { extensions, signal } = context
  const material = source.material
  const baseSlot = unlitBaseSlot(material)
  const hdrp = material.profile === 'hdrp-unlit'
  const issues = new Set(surface.issues)
  const channels = []
  const { slots, load, add } = bundleTextureBindings(source, primitive, context, issues, channels)
  const tint = (material.profile === 'builtin-unlit'
    ? (baseSlot ? null : material.color) : material.baseColor) ?? [1, 1, 1, 1]
  const pbr = {
    baseColorFactor: tint.map((value, channel) => channel < 3 ? linearColor(unit(value)) : unit(value)),
    metallicFactor: 0, roughnessFactor: 1,
  }
  const preview = { name: source.name, pbrMetallicRoughness: pbr, extensions: { [unlitExtension]: {} } }
  if (surface.alphaMode !== 'OPAQUE') preview.alphaMode = surface.alphaMode
  if (surface.alphaCutoff !== undefined) preview.alphaCutoff = surface.alphaCutoff
  if (surface.doubleSided) preview.doubleSided = true
  if (hdrp && material.emissionColor?.slice(0, 3).some(value => value > 0)) issues.add('unlit-emission-unavailable')
  extensions.add(unlitExtension)
  if (!baseSlot) return { preview, issues, channels }

  const alphaRange = [material.numbers._AlphaRemapMin ?? 0, material.numbers._AlphaRemapMax ?? 1]
  const remapAlpha = hdrp && surface.alphaMode !== 'OPAQUE' && (alphaRange[0] !== 0 || alphaRange[1] !== 1)
  if (remapAlpha) pbr.baseColorFactor[3] *= remapped(1, alphaRange)
  const base = await load(baseSlot, 'srgb', remapAlpha ? decodedAlpha : null, remapAlpha)
  if (base) {
    const { texture, bytes, image } = base
    const key = remapAlpha ? ['unlit-alpha', texture.id, ...alphaRange].join(':') : texture.id
    const transform = (material.profile === 'builtin-unlit' ? material.mainTransform : material.baseTransform) ?? slots.get(baseSlot)
    const info = add(key, remapAlpha ? () => hdrpAlpha(image, alphaRange, 1, signal) : bytes, texture, 'baseColor', transform)
    if (info) {
      pbr.baseColorTexture = info
      if (remapAlpha) pbr.baseColorFactor[3] = unit(tint[3])
    }
  }
  return { preview, issues, channels }
}
