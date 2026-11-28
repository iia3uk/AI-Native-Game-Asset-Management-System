import { unityMaterialSlot } from '../../../materials/unity/shaders.mjs'

const specularFlag = '_MATERIAL_FEATURE_SPECULAR_COLOR'
const unsupportedWorkflows = ['_MATERIAL_FEATURE_SUBSURFACE_SCATTERING', '_MATERIAL_FEATURE_TRANSMISSION',
  '_MATERIAL_FEATURE_ANISOTROPY', '_MATERIAL_FEATURE_IRIDESCENCE']
const validUv = (mask, index) => Number.isInteger(index) && index >= 0 && index < 4 &&
  (mask?.every((value, channel) => value === Number(index === channel)) ?? index === 0)

function verifiedUv(index, mask, active) {
  if (!validUv(mask, index)) return null
  if (index === 2 && !active.has('_REQUIRE_UV2') && !active.has('_REQUIRE_UV3')) return null
  if (index === 3 && !active.has('_REQUIRE_UV3')) return null
  return index
}

export function hdrpUv(material, active, emission = false) {
  const { numbers, vectors } = material
  const index = emission ? numbers._UVEmissive : numbers._UVBase
  if (emission && index === 6 && active.has('_EMISSIVE_MAPPING_BASE')) return hdrpUv(material, active)
  const prefix = emission ? '_EMISSIVE_MAPPING_' : '_MAPPING_'
  if (active.has(prefix + 'PLANAR') || active.has(prefix + 'TRIPLANAR') || (emission && active.has(prefix + 'BASE'))) return null
  const mask = emission ? vectors?._UVMappingMaskEmissive : vectors?._UVMappingMask
  return verifiedUv(index, mask, active)
}

export function hdrpDetailUv(material, active) {
  if (active.has('_MAPPING_PLANAR') || active.has('_MAPPING_TRIPLANAR')) return null
  return verifiedUv(material.numbers._UVDetail, material.vectors?._UVDetailsMappingMask, active)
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
  if (property === '_DetailMap') return [
    { role: 'detailColor', channels: 'r', colorSpace: 'linear' },
    { role: 'detailNormal', channels: 'ag', colorSpace: 'linear' },
    { role: 'detailRoughness', channels: 'b', colorSpace: 'linear' },
  ]
  const roles = unityMaterialSlot('hdrp-lit', property, {}, active)
  const coverage = material.numbers._SurfaceType === 1 || material.numbers._AlphaCutoffEnable === 1
  return roles.filter(({ role }) => (role !== 'opacity' || coverage) &&
    (role !== 'metallic' || !active.has(specularFlag)))
}
