import { bundleMemberPattern } from './member.mjs'

const posInt = (value, max) => Number.isInteger(value) && value >= 1 && value <= max

export function animationSummary(value) {
  const { duration, tracks, keys, layout } = value ?? {}
  return Number.isFinite(duration) && duration > 0 && duration <= 600 &&
    posInt(tracks, 256) && posInt(keys, 32768) && keys >= tracks && ['named', 'generic'].includes(layout)
    ? { duration, tracks, keys, layout } : null
}

export function animationReferences(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 32) return null
  const refs = new Set()
  return value.every(ref => {
    if (typeof ref?.member !== 'string' || !bundleMemberPattern.test(ref.member) ||
        typeof ref.pathId !== 'string' || !/^-?[1-9]\d{0,18}$/.test(ref.pathId)) return false
    const id = BigInt(ref.pathId)
    const key = ref.member + ':' + ref.pathId
    if (id < -(1n << 63n) || id >= 1n << 63n || refs.has(key)) return false
    refs.add(key)
    return true
  }) ? value.map(({ member, pathId }) => ({ member, pathId })) : null
}

export function animationDocument(data, entry) {
  if (data?.version !== 1 || data.coordinateSystem !== 'gltf' || data.name !== entry.name ||
      data.layout !== entry.animation.layout || data.duration !== entry.animation.duration ||
      !Array.isArray(data.tracks) || data.tracks.length !== entry.animation.tracks) return false
  let keys = 0
  const targets = new Set()
  for (const track of data.tracks) {
    const { path, pathHash, property, interpolation, times, values } = track ?? {}
    if (data.layout === 'named') {
      if (typeof path !== 'string' || path.length > 1024 || /\p{Cc}/u.test(path) || pathHash !== undefined) return false
    } else if (path !== undefined || !Number.isInteger(pathHash) || pathHash < 0 || pathHash > 0xffffffff) return false
    const target = (path ?? pathHash) + ':' + property
    if (targets.has(target) || !['translation', 'rotation', 'scale'].includes(property) ||
        !['LINEAR', 'STEP', 'CUBICSPLINE'].includes(interpolation) ||
        !Array.isArray(times) || !posInt(times.length, 4096) ||
        (interpolation === 'CUBICSPLINE' && times.length < 2) ||
        !times.every((time, index) => Number.isFinite(time) && time >= 0 && time <= data.duration &&
          (!index || time > times[index - 1]))) return false
    targets.add(target)
    keys += times.length
    const width = property === 'rotation' ? 4 : 3
    const rate = interpolation === 'CUBICSPLINE' ? 3 : 1
    if (!Array.isArray(values) || values.length !== times.length * width * rate ||
        values.some(value => !Number.isFinite(value) || Math.abs(value) > 1e8)) return false
  }
  return keys === entry.animation.keys
}
