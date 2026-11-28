import { unityMaterialSlot } from '../../../materials/unity/shaders.mjs'
import { unit } from './standard-slots.mjs'

const baseAlpha = '_GLOSSINESS_FROM_BASE_ALPHA'
const specularMap = '_SPECGLOSSMAP'
const specularColor = '_SPECULAR_COLOR'

export function simpleLitSettings(material, active) {
  const mapped = active.has(specularMap)
  const constant = active.has(specularColor)
  const disabled = !mapped && !constant
  const smoothAlbedo = !disabled && active.has(baseAlpha)
  // Unity's GUI copies smoothness into the alpha of the selected tint.
  // The shader samples that stored alpha even when the editor slider disagrees.
  const tintAlpha = smoothAlbedo ? material.baseColor?.[3] ?? 1 : material.specularColor?.[3] ?? .5
  const smoothness = disabled ? 0 : unit(tintAlpha)
  const { _SpecularHighlights: highlights, _Surface: surface, _SmoothnessSource: smoothnessSource } = material.numbers
  const expectedBaseAlpha = !disabled && surface === 0 && smoothnessSource === 1
  return { specular: true, disabled, glossMap: mapped, color: material.baseColor, transform: material.baseTransform,
    smoothAlbedo, smoothness, consistentWorkflow: !(mapped && constant) && (disabled ? highlights === 1 : highlights === 0) &&
      active.has(baseAlpha) === expectedBaseAlpha }
}

export function simpleLitSlotActive(property, active) {
  switch (property) {
    case '_MainTex':
    case '_OcclusionMap':
    case '_MetallicGlossMap': return false
    case '_SpecGlossMap': return active.has(specularMap)
    case '_BumpMap': return active.has('_NORMALMAP')
    case '_EmissionMap': return active.has('_EMISSION')
    default: return true
  }
}

export function simpleLitSlotRoles(material, property, active) {
  const roles = unityMaterialSlot('urp-simple-lit', property, {}, active)
  return roles.filter(({ role }) => role !== 'opacity' || material.numbers._Surface === 1 || material.numbers._AlphaClip === 1)
}
