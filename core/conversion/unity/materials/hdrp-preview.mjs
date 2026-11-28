import { bundleTextureBindings, decodedAlpha, emissiveFactor, linearColor, packedNormal, specularName } from './bundle-texture-binding.mjs'
import { hdrpSlotActive, hdrpUv, hdrpWorkflow } from './hdrp-lit.mjs'
import { hdrpAlpha, hdrpMask, remapped } from './hdrp-pixels.mjs'
import { tangentNormal } from './standard-pixels.mjs'
import { unit } from './standard-slots.mjs'

const baseProperty = '_BaseColorMap'
const emissionProperty = '_EmissiveColorMap'
const supported = new Set([baseProperty, '_MaskMap', '_NormalMap', emissionProperty, '_SpecularColorMap'])
const advanced = new Set(['_DETAIL_MAP', '_HEIGHTMAP', '_BENTNORMALMAP', '_TANGENTMAP',
  '_MATERIAL_FEATURE_CLEAR_COAT', '_SPECULAR_OCCLUSION_FROM_BENT_NORMAL_MAP', '_ENABLE_GEOMETRIC_SPECULAR_AA'])

export async function hdrpPreview(source, primitive, surface, context) {
  const { extensions, signal } = context
  const material = source.material
  const { numbers } = material
  const active = new Set(material.keywords)
  const uv = hdrpUv(material, active)
  const workflow = hdrpWorkflow(material, active)
  const issues = new Set(surface.issues)
  const channels = []
  if (uv === null || !workflow) {
    issues.add(uv === null ? 'unsupported-uv-mapping' : 'unsupported-material-feature')
    return { preview: null, issues, channels }
  }
  const { slots, load, add } = bundleTextureBindings(source, primitive, context, issues, channels)
  const transform = material.baseTransform ?? slots.get(baseProperty)
  const addBase = (key, bytes, texture, role) => add(key, bytes, texture, role, transform, uv)
  const uses = property => hdrpSlotActive(property, active)
  const range = name => [numbers['_' + name + 'RemapMin'] ?? 0, numbers['_' + name + 'RemapMax'] ?? 1]
  const sourceColor = (material.baseColor ?? [1, 1, 1, 1]).map(unit)
  const specular = workflow === 'specular'
  const pbr = { baseColorFactor: sourceColor.map((value, channel) => channel < 3 ? linearColor(value) : value),
    metallicFactor: specular ? 0 : unit(numbers._Metallic ?? 0), roughnessFactor: 1 - unit(numbers._Smoothness ?? .5) }
  const preview = { name: source.name, pbrMetallicRoughness: pbr }
  if (surface.alphaMode !== 'OPAQUE') preview.alphaMode = surface.alphaMode
  if (surface.alphaCutoff !== undefined) preview.alphaCutoff = surface.alphaCutoff
  if (surface.doubleSided) preview.doubleSided = true
  if ([...slots.keys()].some(property => !supported.has(property) && uses(property)) ||
      [...active].some(keyword => advanced.has(keyword))) issues.add('unsupported-material-feature')

  const alphaRange = range('Alpha')
  const remapAlpha = surface.alphaMode !== 'OPAQUE' && (alphaRange[0] !== 0 || alphaRange[1] !== 1)
  const base = await load(baseProperty, 'srgb', remapAlpha ? decodedAlpha : null, remapAlpha, false, uv)
  if (remapAlpha) pbr.baseColorFactor[3] = remapped(sourceColor[3], alphaRange)
  if (base) {
    const { texture, bytes, image } = base
    const key = remapAlpha ? ['hdrp-alpha', texture.id, ...alphaRange, sourceColor[3]].join(':') : texture.id
    const product = remapAlpha ? () => hdrpAlpha(image, alphaRange, sourceColor[3], signal) : bytes
    const info = addBase(key, product, texture, 'baseColor')
    if (info) {
      pbr.baseColorTexture = info
      if (remapAlpha) pbr.baseColorFactor[3] = 1
    }
  }

  if (uses('_MaskMap')) {
    const mask = await load('_MaskMap', 'linear', decodedAlpha, true, true, uv)
    if (mask) {
      const remaps = { metallic: range('Metallic'), occlusion: range('AO'), smoothness: range('Smoothness') }
      const key = ['hdrp-mask', mask.texture.id, ...Object.values(remaps).flat()].join(':')
      const product = () => hdrpMask(mask.image, remaps, signal)
      const info = addBase(key, product, mask.texture, specular ? 'roughness' : 'metallicRoughness')
      if (info) {
        pbr.metallicRoughnessTexture = info
        pbr.roughnessFactor = 1
        if (!specular) pbr.metallicFactor = 1
        preview.occlusionTexture = addBase(key, product, mask.texture, 'occlusion')
      }
    }
  }

  if (specular) {
    issues.add('hdrp-specular-approximation')
    if (!material.specularColor) issues.add('specular-color-unavailable')
    const tint = (material.specularColor?.slice(0, 3) ?? [1, 1, 1]).map(value => linearColor(unit(value)) / .04)
    const map = uses('_SpecularColorMap') && await load('_SpecularColorMap', 'srgb', null, false, true, uv)
    const info = map && addBase(map.texture.id, map.bytes, map.texture, 'specular')
    extensions.add(specularName)
    preview.extensions = { [specularName]: { specularColorFactor: tint, ...(info && { specularColorTexture: info }) } }
  }

  if (active.has('_NORMALMAP')) {
    const tangent = primitive.attributes?.TANGENT !== undefined && primitive.attributes?.NORMAL !== undefined
    if (!uses('_NormalMap') || (numbers._NormalMapSpace ?? 0) !== 0) issues.add('unsupported-material-feature')
    else if (!tangent) issues.add('normal-tangent-missing')
    else {
      const normal = await load('_NormalMap', 'linear', packedNormal, true, !active.has('_DETAIL_MAP'), uv)
      if (normal) {
        const scale = numbers._NormalScale ?? 1
        const info = addBase('normal:' + normal.texture.id + ':' + scale,
          () => tangentNormal(normal.image, scale, signal), normal.texture, 'normal')
        if (info) preview.normalTexture = info
      }
    }
  }

  if (material.emissionColor?.slice(0, 3).some(value => value > 0)) {
    emissiveFactor(preview, material.emissionColor, extensions)
    if ((numbers._EmissiveExposureWeight ?? 1) !== 1 || numbers._AlbedoAffectEmissive) issues.add('unsupported-material-feature')
    if (uses(emissionProperty)) {
      const emissionUv = hdrpUv(material, active, true)
      if (emissionUv === null) issues.add('unsupported-uv-mapping')
      else {
        const emission = await load(emissionProperty, 'srgb', null, false, true, emissionUv)
        const emissionTransform = active.has('_EMISSIVE_MAPPING_BASE') ? transform : slots.get(emissionProperty)
        const info = emission && add(emission.texture.id, emission.bytes, emission.texture, 'emissive', emissionTransform, emissionUv)
        if (info) preview.emissiveTexture = info
      }
    }
  }
  return { preview, issues, channels }
}
