import { unit } from './standard-slots.mjs'

const baseSlots = new Map([['urp-unlit', '_BaseMap'], ['hdrp-unlit', '_UnlitColorMap'], ['builtin-unlit', '_MainTex']])
const builtInModes = new Map([
  ['Unlit/Color', 'OPAQUE'], ['Unlit/Texture', 'OPAQUE'], ['Unlit/Transparent', 'BLEND'], ['Unlit/Transparent Cutout', 'MASK'],
])

export const unlitProfile = profile => baseSlots.has(profile)
export const unlitBaseSlot = ({ profile, shaderName }) => shaderName === 'Unlit/Color' ? null : baseSlots.get(profile)

export function builtinUnlitSurface(material) {
  const alphaMode = builtInModes.get(material.shaderName)
  if (!alphaMode) return null
  return { alphaMode, doubleSided: false, ...(alphaMode === 'MASK' && { alphaCutoff: unit(material.numbers._Cutoff ?? .5) }) }
}

export function unlitBindingRoles(material, property, surface) {
  if (property === unlitBaseSlot(material)) {
    const roles = [{ role: 'baseColor', channels: 'rgb', colorSpace: 'srgb' }]
    const numbers = material.numbers
    const coverage = ['MASK', 'BLEND'].includes(surface?.alphaMode) ||
      (material.profile === 'urp-unlit' && (numbers._Surface === 1 || numbers._AlphaClip === 1)) ||
      (material.profile === 'hdrp-unlit' && (numbers._SurfaceType === 1 || numbers._AlphaCutoffEnable === 1))
    if (coverage) roles.push({ role: 'opacity', channels: 'a', colorSpace: 'linear' })
    return roles
  }
  if (material.profile === 'hdrp-unlit' && property === '_EmissiveColorMap') {
    return [{ role: 'emissive', channels: 'rgb', colorSpace: 'srgb' }]
  }
  return []
}

export function unlitBindingActive(material, property, keywords) {
  if (property === unlitBaseSlot(material)) return true
  if (material.profile === 'hdrp-unlit' && property === '_EmissiveColorMap') return keywords.has('_EMISSIVE_COLOR_MAP')
  return false
}
