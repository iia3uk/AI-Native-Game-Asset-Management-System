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

export const validDefoldTextureEdge = edge => Number.isSafeInteger(edge) && edge > 0 && edge <= 1_000_000

export function defoldTextureProfile(platform, folder, maxEdge) {
  const limits = profiles.get(platform)
  if (!limits) return null
  if (maxEdge !== undefined && !validDefoldTextureEdge(maxEdge)) return null
  const edge = maxEdge ?? limits.maxTextureEdge
  const path = '/' + folder + '/**'
  const format = 'formats { format: TEXTURE_FORMAT_RGBA'
  const basis = ' compressor: "BasisU" compressor_preset: "BASISU_HIGH"'
  const selection = (pattern, name) => 'path_settings { path: ' + JSON.stringify(pattern) + ' profile: "' + name + '" }\n'
  const profile = (name, options) => 'profiles { name: "' + name + '" platforms { os: OS_ID_GENERIC ' + format +
    (options.compressed ? basis : '') + ' } max_texture_size: ' + edge + ' mipmaps: false' +
    (options.model ? ' premultiply_alpha: false' : '') + ' } }\n'
  const optimized = maxEdge !== undefined
  const compressed = edge >= 4 && (platform === 'mobile' || platform === 'html5')
  const atlas = compressed || optimized
  const suffix = optimized ? ' ' + platform + ' ' + edge : ''
  const maps = 'Asset Viewer Media' + suffix
  const sprites = 'Asset Viewer Atlas' + suffix
  return (atlas ? selection(path + '/*.atlas', sprites) +
      selection(path + '/*.tilesource', sprites) : '') + selection(path, maps) +
    profile(maps, { compressed: compressed && optimized, model: optimized }) +
    (atlas ? profile(sprites, { compressed }) : '')
}
