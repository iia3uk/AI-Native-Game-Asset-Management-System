const profiles = new Map([
  ['desktop', { maxTriangles: 100_000, maxTextureEdge: 4096 }],
  ['mobile', { maxTriangles: 20_000, maxTextureEdge: 2048 }],
  ['html5', { maxTriangles: 20_000, maxTextureEdge: 2048 }],
])

export function defoldPlatform(target) {
  const name = target.trim().toLowerCase()
  if (['html5', 'web', 'wasm-web'].includes(name)) return 'html5'
  if (['mobile', 'android', 'arm64-android', 'ios', 'arm64-ios'].includes(name)) return 'mobile'
  return name === 'desktop' ? 'desktop' : null
}

export function defoldPlatformLimits(target) {
  return profiles.get(defoldPlatform(target)) ?? {}
}

export function defoldTextureProfile(platform, folder) {
  const limits = profiles.get(platform)
  if (!limits) return null
  const path = '/' + folder + '/**'
  const format = 'formats { format: TEXTURE_FORMAT_RGBA'
  const selection = (pattern, name) => 'path_settings { path: ' + JSON.stringify(pattern) + ' profile: "' + name + '" }\n'
  const profile = (name, format) => 'profiles { name: "' + name + '" platforms { os: OS_ID_GENERIC ' + format +
    ' } max_texture_size: ' + limits.maxTextureEdge + ' mipmaps: false } }\n'
  const compressed = platform === 'mobile' || platform === 'html5'
  return (compressed ? selection(path + '/*.atlas', 'Asset Viewer Atlas') +
      selection(path + '/*.tilesource', 'Asset Viewer Atlas') : '') +
    selection(path, 'Asset Viewer Media') +
    profile('Asset Viewer Media', format) +
    (compressed ? profile('Asset Viewer Atlas', format + ' compressor: "BasisU" compressor_preset: "BASISU_HIGH"') : '')
}
