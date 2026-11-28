import { unityMaterialSlot } from '../../../materials/unity/shaders.mjs'
import { unit } from './standard-slots.mjs'

const transparentKeyword = '_SURFACE_TYPE_TRANSPARENT'
const premultipliedKeyword = '_ALPHAPREMULTIPLY_ON'
const modulatedKeyword = '_ALPHAMODULATE_ON'
const specularKeyword = '_SPECULAR_SETUP'
const glossKeyword = '_METALLICSPECGLOSSMAP'

export function urpSurface({ numbers, keywords }) {
  const { _Surface: surface, _Blend: blend, _AlphaClip: clip, _Cull: cull, _Cutoff: cutoff,
    _SrcBlend: source, _DstBlend: destination, _ZWrite: depthWrite, _BlendModePreserveSpecular: preserve,
    _SrcBlendAlpha: sourceAlpha, _DstBlendAlpha: destinationAlpha } = numbers
  const active = new Set(keywords)
  const invalid = issue => ({ surface, blend, alphaMode: null, issue })
  if (cull !== 0 && cull !== 2) return invalid('unsupported-cull')
  const doubleSided = cull === 0
  const clipped = clip === 1
  if (!keywords || ![0, 1].includes(clip) || clipped !== active.has('_ALPHATEST_ON') ||
      active.has(modulatedKeyword)) return invalid('unsupported-alpha')
  const transparent = active.has(transparentKeyword)
  const premultiplied = active.has(premultipliedKeyword)
  if (surface === 0 && !transparent && !premultiplied &&
      source === 1 && destination === 0 && sourceAlpha === 1 && destinationAlpha === 0 && depthWrite === 1) {
    return { surface, blend, alphaMode: clipped ? 'MASK' : 'OPAQUE', doubleSided,
      ...(clipped && { alphaCutoff: unit(cutoff ?? .5) }) }
  }
  const supportedAlpha = preserve === 0 && source === 5 && !premultiplied ||
    preserve === 1 && source === 1 && premultiplied
  if (surface === 1 && transparent && blend === 0 && !clipped && supportedAlpha &&
      destination === 10 && sourceAlpha === 1 && destinationAlpha === 10 && depthWrite === 0) {
    return { surface, blend, alphaMode: 'BLEND', doubleSided,
      ...(premultiplied && { issue: 'transparent-specular-approximation' }) }
  }
  return invalid('unsupported-alpha')
}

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
    default: return true
  }
}

export function urpSlotRoles(material, property, active) {
  const roles = unityMaterialSlot('urp-lit', property, {}, active)
  return roles.filter(({ role }) => role !== 'opacity' || material.numbers._Surface === 1 || material.numbers._AlphaClip === 1)
}
