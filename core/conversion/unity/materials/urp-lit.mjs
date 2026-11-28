import { unityMaterialSlot } from '../../../materials/unity/shaders.mjs'
import { unit } from './standard-slots.mjs'
import { urpDetailActive } from './detail-slots.mjs'

const specularKeyword = '_SPECULAR_SETUP'
const glossKeyword = '_METALLICSPECGLOSSMAP'

export function urpLitSettings(material, active) {
  const specular = active.has(specularKeyword)
  return { specular, glossMap: active.has(glossKeyword), color: material.baseColor,
    smoothness: unit(material.numbers._Smoothness ?? .5),
    transform: material.baseTransform, consistentWorkflow: material.numbers._WorkflowMode === (specular ? 0 : 1) }
}

export function urpSlotActive(property, active) {
  switch (property) {
    case '_MainTex': return false
    case '_MetallicGlossMap': return active.has(glossKeyword) && !active.has(specularKeyword)
    case '_SpecGlossMap': return active.has(glossKeyword) && active.has(specularKeyword)
    case '_OcclusionMap': return active.has('_OCCLUSIONMAP')
    case '_BumpMap': return active.has('_NORMALMAP')
    case '_EmissionMap': return active.has('_EMISSION')
    case '_ParallaxMap': return active.has('_PARALLAXMAP')
    case '_DetailMask':
    case '_DetailAlbedoMap':
    case '_DetailNormalMap': return urpDetailActive(active)
    default: return true
  }
}

export function urpSlotRoles(material, property, active) {
  switch (property) {
    case '_DetailMask': return [{ role: 'detailMask', channels: 'a', colorSpace: 'linear' }]
    case '_DetailAlbedoMap': return [{ role: 'detailColor', channels: 'rgb' }]
    case '_DetailNormalMap': return [{ role: 'detailNormal', channels: 'rg-or-ag', colorSpace: 'linear' }]
  }
  const roles = unityMaterialSlot('urp-lit', property, {}, active)
  return roles.filter(({ role }) => role !== 'opacity' || material.numbers._Surface === 1 || material.numbers._AlphaClip === 1)
}
