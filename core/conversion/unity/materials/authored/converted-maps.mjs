const surfaceMaps = [
  ['baseColorTexture', 'baseColorFactor'],
  ['metallicRoughnessTexture', 'metallicFactor', 'roughnessFactor'],
]
const materialMaps = [['normalTexture'], ['occlusionTexture'], ['emissiveTexture', 'emissiveFactor']]

function retainMaps(source, target, maps) {
  for (const [map, ...factors] of maps) {
    if (!source?.[map] || target[map]) continue
    target[map] = source[map]
    for (const factor of factors) {
      if (source[factor] === undefined) delete target[factor]
      else target[factor] = source[factor]
    }
  }
}

export function retainConvertedMaps(source, target) {
  retainMaps(source.pbrMetallicRoughness, target.pbrMetallicRoughness, surfaceMaps)
  retainMaps(source, target, materialMaps)
}
