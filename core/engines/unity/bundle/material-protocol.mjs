import { bundleMemberPattern } from './member.mjs'

const pathIdPattern = /^-?[1-9]\d{0,18}$/
const numericProperties = ['_Mode', '_Cutoff', '_Metallic', '_Glossiness', '_GlossMapScale',
  '_OcclusionStrength', '_BumpScale', '_SmoothnessTextureChannel', '_SrcBlend', '_DstBlend', '_ZWrite',
  '_WorkflowMode', '_Smoothness', '_Surface', '_Blend', '_AlphaClip', '_Cull', '_SrcBlendAlpha', '_DstBlendAlpha',
  '_BlendModePreserveSpecular', '_AlphaToMask', '_DetailAlbedoMapScale', '_DetailNormalMapScale', '_SpecularHighlights',
  '_SmoothnessSource', '_UVSec', '_MaterialID', '_MetallicRemapMin', '_MetallicRemapMax', '_AORemapMin', '_AORemapMax',
  '_SmoothnessRemapMin', '_SmoothnessRemapMax', '_AlphaRemapMin', '_AlphaRemapMax',
  '_SurfaceType', '_BlendMode', '_AlphaSrcBlend', '_AlphaDstBlend', '_CullMode', '_CullModeForward',
  '_AlphaCutoffEnable', '_AlphaCutoff', '_DoubleSidedEnable', '_DoubleSidedNormalMode',
  '_EnableBlendModePreserveSpecularLighting', '_UVBase', '_UVDetail', '_UVEmissive',
  '_NormalScale', '_NormalMapSpace', '_AlbedoAffectEmissive', '_EmissiveExposureWeight',
  '_RefractionModel', '_DistortionEnable', '_DistortionOnly', '_EnableGeometricSpecularAA',
  '_DetailAlbedoScale', '_DetailNormalScale', '_DetailSmoothnessScale', '_LinkDetailsWithBase']
const vectorProperties = ['_UVMappingMask', '_UVDetailsMappingMask', '_UVMappingMaskEmissive', '_DoubleSidedConstants',
  '_EmissiveColor', '_SpecularColor', '_UnlitColor']
const shaders = new Map([
  ['standard-specular', 'Standard (Specular setup)'],
  ['urp-lit', 'Universal Render Pipeline/Lit'],
  ['urp-simple-lit', 'Universal Render Pipeline/Simple Lit'],
  ['urp-unlit', 'Universal Render Pipeline/Unlit'],
  ['hdrp-lit', 'HDRP/Lit'],
  ['hdrp-unlit', 'HDRP/Unlit'],
])
const builtinUnlit = new Set(['Unlit/Color', 'Unlit/Texture', 'Unlit/Transparent', 'Unlit/Transparent Cutout'])
const validKeywords = values => Array.isArray(values) && values.length <= 256 && new Set(values).size === values.length &&
  values.every(value => typeof value === 'string' && /^[^\s\p{Cc}]{1,80}$/u.test(value))
const vector = (values, length) => Array.isArray(values) && values.length === length &&
  values.every(value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 3.403e38)

function reference(value) {
  if (!Number.isInteger(value?.fileId) || value.fileId < 0 || value.fileId > 0x7fff_ffff ||
      typeof value.pathId !== 'string' || !pathIdPattern.test(value.pathId)) return null
  const id = BigInt(value.pathId)
  if (id < -(1n << 63n) || id >= 1n << 63n) return null
  const { fileId, pathId, targetMember } = value
  if (targetMember !== undefined && (!fileId || typeof targetMember !== 'string' || !bundleMemberPattern.test(targetMember))) return null
  return { fileId, pathId, ...(targetMember && { targetMember }) }
}
export function materialSource(value) {
  if (!value || (value.profile !== null && value.profile !== 'standard' && value.profile !== 'builtin-unlit' && !shaders.has(value.profile)) ||
      !Array.isArray(value.textures) || value.textures.length > 64 ||
      !value.numbers || typeof value.numbers !== 'object' || Array.isArray(value.numbers) ||
      (value.color !== null && !vector(value.color, 4))) return null
  const { keywords, inactiveKeywords, emissionColor, mainTransform, shaderName, specularColor, baseColor, baseTransform, detailTransform } = value
  if ((keywords !== undefined && !validKeywords(keywords)) ||
      (inactiveKeywords !== undefined && !validKeywords(inactiveKeywords))) return null
  if (shaderName !== undefined && (typeof shaderName !== 'string' || !/^[^\p{Cc}]{1,180}$/u.test(shaderName))) return null
  if (shaders.has(value.profile) && shaderName !== shaders.get(value.profile)) return null
  if (value.profile === 'builtin-unlit' && !builtinUnlit.has(shaderName)) return null
  if (value.profile === 'standard' && shaderName !== undefined && shaderName !== 'Standard') return null
  if ([specularColor, emissionColor, baseColor].some(color => color !== undefined && !vector(color, 4))) return null
  if ([mainTransform, baseTransform, detailTransform].some(transform => transform !== undefined &&
      (!vector(transform?.scale, 2) || !vector(transform?.offset, 2)))) return null
  const shader = reference(value.shader)
  if ((value.shader !== null || value.profile || shaderName) && !shader) return null
  const numbers = {}
  for (const [name, number] of Object.entries(value.numbers)) {
    if (!numericProperties.includes(name) || !vector([number], 1)) return null
    numbers[name] = number
  }
  let vectors
  if (value.vectors !== undefined) {
    if (!value.vectors || typeof value.vectors !== 'object' || Array.isArray(value.vectors)) return null
    const entries = Object.entries(value.vectors)
    if (!entries.length || entries.length > vectorProperties.length ||
        entries.some(([name, data]) => !vectorProperties.includes(name) || !vector(data, 4))) return null
    vectors = Object.fromEntries(entries)
  }
  const textures = []
  const properties = new Set()
  for (const slot of value.textures) {
    const texture = reference(slot?.texture)
    if (!texture || typeof slot.property !== 'string' || !slot.property.length || slot.property.length > 80 ||
        /\p{Cc}/u.test(slot.property) ||
        properties.has(slot.property) || !vector(slot.scale, 2) || !vector(slot.offset, 2)) return null
    properties.add(slot.property)
    const { property, scale, offset } = slot
    textures.push({ property, texture, scale, offset })
  }
  return { shader, profile: value.profile, textures, numbers, color: value.color,
    ...(shaderName && { shaderName }), ...(specularColor && { specularColor }), ...(inactiveKeywords && { inactiveKeywords }),
    ...(keywords && { keywords }), ...(emissionColor && { emissionColor }), ...(baseColor && { baseColor }),
    ...(baseTransform && { baseTransform: { scale: baseTransform.scale, offset: baseTransform.offset } }),
    ...(mainTransform && { mainTransform: { scale: mainTransform.scale, offset: mainTransform.offset } }),
    ...(detailTransform && { detailTransform: { scale: detailTransform.scale, offset: detailTransform.offset } }),
    ...(vectors && { vectors }) }
}

export function meshMaterialSlots(value) {
  if (!value) return null
  const { rendererMember } = value
  if (rendererMember === undefined && ['ambiguous', 'unresolved'].includes(value.status) && value.slots === null) return { status: value.status }
  if (value.status !== 'linked' || !Array.isArray(value.slots) || value.slots.length > 128) return null
  if (rendererMember !== undefined && (typeof rendererMember !== 'string' || !bundleMemberPattern.test(rendererMember))) return null
  const slots = []
  for (const slot of value.slots) {
    const link = reference(slot)
    if (slot !== null && !link) return null
    slots.push(link)
  }
  return { status: 'linked', slots, ...(rendererMember && { rendererMember }) }
}
