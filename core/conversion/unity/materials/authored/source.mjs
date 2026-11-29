import { unityShaderProfile } from '../../../../materials/unity/shaders.mjs'

export function packageLitMaterial(material) {
  if (!material || material.parent?.fileID && material.parent.fileID !== '0' || material.textures.length > 64) return null
  const profile = unityShaderProfile(material.shader)
  if (!profile) return null
  const textures = material.textures.filter(({ reference }) => reference && reference.fileID !== '0')
    .map(({ property, reference, scale, offset }) => ({ property, texture: reference, scale: scale ?? [1, 1], offset: offset ?? [0, 0] }))
  if (new Set(textures.map(({ property }) => property)).size !== textures.length ||
      textures.some(({ scale, offset }) => [...scale, ...offset].some(value => Math.abs(value) > 1e4))) return null
  const { colors, numbers, keywords } = material
  return { profile, textures, numbers, keywords, color: colors._Color, baseColor: colors._BaseColor,
    specularColor: colors._SpecColor ?? colors._SpecularColor, emissionColor: profile === 'hdrp-lit' ? colors._EmissiveColor : colors._EmissionColor,
    vectors: colors }
}
