import { unityMaterialSlot } from '../../../materials/unity/shaders.mjs'
import { unit } from './standard-slots.mjs'

const specularFlag = '_MATERIAL_FEATURE_SPECULAR_COLOR'
const unsupportedWorkflows = ['_MATERIAL_FEATURE_SUBSURFACE_SCATTERING', '_MATERIAL_FEATURE_TRANSMISSION',
  '_MATERIAL_FEATURE_ANISOTROPY', '_MATERIAL_FEATURE_IRIDESCENCE']
const validUv = (mask, index) => Number.isInteger(index) && index >= 0 && index < 4 &&
  (mask?.every((value, channel) => value === Number(index === channel)) ?? index === 0)

export function hdrpSurface({ numbers, keywords, vectors }) {
  const { _SurfaceType: surface, _BlendMode: blend, _SrcBlend: source, _DstBlend: destination,
    _AlphaSrcBlend: sourceAlpha, _AlphaDstBlend: destinationAlpha, _ZWrite: depth,
    _CullMode: cull, _CullModeForward: forwardCull, _DoubleSidedEnable: sides, _AlphaCutoffEnable: alphaClip,
    _AlphaCutoff: cutoff, _EnableBlendModePreserveSpecularLighting: preserve } = numbers
  const invalid = issue => ({ surface, blend, alphaMode: null, issue })
  const active = new Set(keywords)
  const doubleSided = sides === 1
  const clip = alphaClip === 1
  if (![0, 1].includes(sides) || active.has('_DOUBLESIDED_ON') !== doubleSided ||
      cull !== (doubleSided ? 0 : 2) || forwardCull !== cull) return invalid('unsupported-cull')
  if (!keywords || ![0, 1].includes(alphaClip) || active.has('_ALPHATEST_ON') !== clip ||
      active.has('_SURFACE_TYPE_TRANSPARENT') !== (surface === 1)) return invalid('unsupported-alpha')
  const backface = vectors?._DoubleSidedConstants
  const issues = []
  if (doubleSided && (numbers._DoubleSidedNormalMode !== 0 || !backface?.slice(0, 3).every(value => value === -1))) {
    issues.push('hdrp-backface-normal-approximation')
  }
  const surfaceInfo = { surface, blend, doubleSided }
  if (surface === 0 && source === 1 && destination === 0 && sourceAlpha === 1 && destinationAlpha === 0 && depth === 1) {
    return { ...surfaceInfo, alphaMode: clip ? 'MASK' : 'OPAQUE', ...(clip && { alphaCutoff: unit(cutoff ?? .5) }),
      ...(issues.length && { issues }) }
  }
  const refraction = [...active].some(keyword => keyword.startsWith('_REFRACTION_'))
  if (surface === 1 && blend === 0 && !clip && source === 1 && destination === 10 &&
      sourceAlpha === 1 && destinationAlpha === 10 && depth === 0 && [0, 1].includes(preserve) &&
      !refraction && !numbers._RefractionModel && !numbers._DistortionEnable) {
    if (preserve) issues.push('transparent-specular-approximation')
    return { ...surfaceInfo, alphaMode: 'BLEND', ...(issues.length && { issues }) }
  }
  return invalid('unsupported-alpha')
}

export function hdrpUv(material, active, emission = false) {
  const { numbers, vectors } = material
  const index = emission ? numbers._UVEmissive : numbers._UVBase
  if (emission && index === 6 && active.has('_EMISSIVE_MAPPING_BASE')) return hdrpUv(material, active)
  const prefix = emission ? '_EMISSIVE_MAPPING_' : '_MAPPING_'
  if (active.has(prefix + 'PLANAR') || active.has(prefix + 'TRIPLANAR') || (emission && active.has(prefix + 'BASE'))) return null
  const mask = emission ? vectors?._UVMappingMaskEmissive : vectors?._UVMappingMask
  if (!validUv(mask, index)) return null
  if (index === 2 && !active.has('_REQUIRE_UV2') && !active.has('_REQUIRE_UV3')) return null
  if (index === 3 && !active.has('_REQUIRE_UV3')) return null
  return index
}

export function hdrpWorkflow(material, active) {
  if (unsupportedWorkflows.some(keyword => active.has(keyword))) return null
  const id = material.numbers._MaterialID
  if (id === 1 && !active.has(specularFlag)) return 'metallic'
  if (id === 4 && active.has(specularFlag)) return 'specular'
  return null
}

export function hdrpSlotActive(property, active) {
  switch (property) {
    case '_MainTex':
    case '_BaseMap': return false
    case '_MaskMap': return active.has('_MASKMAP')
    case '_NormalMap': return active.has('_NORMALMAP') && active.has('_NORMALMAP_TANGENT_SPACE')
    case '_NormalMapOS': return active.has('_NORMALMAP') && !active.has('_NORMALMAP_TANGENT_SPACE')
    case '_EmissiveColorMap': return active.has('_EMISSIVE_COLOR_MAP')
    case '_SpecularColorMap': return active.has(specularFlag) && active.has('_SPECULARCOLORMAP')
    case '_DetailMap': return active.has('_DETAIL_MAP')
    case '_HeightMap': return active.has('_HEIGHTMAP')
    default: return true
  }
}

export function hdrpSlotRoles(material, property, active) {
  const roles = unityMaterialSlot('hdrp-lit', property, {}, active)
  const coverage = material.numbers._SurfaceType === 1 || material.numbers._AlphaCutoffEnable === 1
  return roles.filter(({ role }) => (role !== 'opacity' || coverage) &&
    (role !== 'metallic' || !active.has(specularFlag)))
}
