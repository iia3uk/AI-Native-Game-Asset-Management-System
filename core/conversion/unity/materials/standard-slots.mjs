import { unityMaterialSlot } from '../../../materials/unity/shaders.mjs'
import { standardDetailActive } from './detail-slots.mjs'

export const smoothnessFromAlbedo = '_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A'
export const unit = value => Math.max(0, Math.min(1, value))

export function standardSlotRoles(material, property) {
  if (material.profile === 'standard' || material.profile === 'standard-specular') {
    switch (property) {
      case '_DetailMask': return [{ role: 'detailMask', channels: 'a', colorSpace: 'linear' }]
      case '_DetailAlbedoMap': return [{ role: 'detailColor', channels: 'rgb' }]
      case '_DetailNormalMap': return [{ role: 'detailNormal', channels: 'rg-or-ag', colorSpace: 'linear' }]
    }
  }
  const active = new Set(material.keywords)
  const roles = unityMaterialSlot(material.profile, property, {}, active)
  return roles.filter(({ role }) => role !== 'opacity' || [1, 2, 3].includes(material.numbers._Mode))
}

export function standardSlotActive(property, active) {
  switch (property) {
    case '_MetallicGlossMap': return active.has('_METALLICGLOSSMAP')
    case '_SpecGlossMap': return active.has('_SPECGLOSSMAP')
    case '_BumpMap': return active.has('_NORMALMAP')
    case '_EmissionMap': return active.has('_EMISSION')
    case '_ParallaxMap': return active.has('_PARALLAXMAP')
    case '_DetailMask':
    case '_DetailAlbedoMap': return standardDetailActive(active)
    case '_DetailNormalMap': return standardDetailActive(active) && active.has('_NORMALMAP')
    default: return true
  }
}
