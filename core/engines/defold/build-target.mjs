import { IndexConflictError, IndexInputError } from '../../index/index-errors.mjs'

export function defoldVersion(value) {
  return typeof value === 'string' && value.length <= 40 &&
    /^\d{1,3}\.\d{1,3}\.\d{1,3}(?:[.-][a-z\d]+)*$/i.test(value) ? value.toLowerCase() : null
}

export const defoldSha1 = value => typeof value === 'string' && /^[\da-f]{40}$/i.test(value) ? value.toLowerCase() : null

export function defoldBuildTarget(value) {
  if (value == null) return null
  const version = defoldVersion(value.version)
  const sha1 = defoldSha1(value.sha1)
  if (!version || (value.sha1 !== undefined && !sha1) || typeof value !== 'object' || Array.isArray(value)) {
    throw new IndexInputError('Укажите версию Defold в формате 1.14.1 и, при необходимости, SHA-1 сборки.', { code: 'defold-target-invalid' })
  }
  return { version, ...(sha1 && { sha1 }) }
}

export function matchesDefoldBuild(target, actual) {
  return Boolean(actual && target.version === actual.version && (!target.sha1 || target.sha1 === actual.sha1))
}

export function supportsDefoldCollisionMesh(version) {
  if (!defoldVersion(version)) return false
  const [major, minor, patch] = version.split(/[.-]/).map(Number)
  return major > 1 || major === 1 && (minor > 13 || minor === 13 && patch >= 2)
}

export function assertBobTarget(target, stamp) {
  if (!target || !stamp || matchesDefoldBuild(target, stamp)) return
  const label = ({ version, sha1 }) => version + (sha1 ? ' (' + sha1 + ')' : '')
  const details = { target: label(target), bob: label(stamp) }
  throw new IndexConflictError('Проект нацелен на Defold ' + details.target + ', выбран Bob ' + details.bob + '.', {
    code: 'defold-bob-mismatch', details,
  })
}
