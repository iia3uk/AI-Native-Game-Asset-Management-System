import { createHash } from 'node:crypto'
import { isOriginalArchiveFormat } from '../archive/formats.mjs'
import { cleanupEligibility } from '../cleanup/candidates.mjs'
import { packageRelationships } from '../export/dependencies.mjs'
import { packageHashPattern } from '../source.mjs'

const processed = new Set(['pending', 'processing', 'extracted', 'converted', 'indexed', 'exported', 'failed',
  'unsupported', 'ready', 'available', 'requires-engine', 'missing-dependencies', 'skipped'])
const ready = new Set(['extracted', 'converted', 'ready'])
const recoveredLinks = new Set(['resolved', 'guid-resolved', 'builtin'])
const recordedFile = (path, sha256) => typeof path === 'string' && path.length > 0 &&
  typeof sha256 === 'string' && packageHashPattern.test(sha256)
const isChunk = role => typeof role === 'string' && /^iostore-.*-chunk$/.test(role)

export function packageRecovery({ assets, archive, format, manifest }, dependencies) {
  const expected = manifest.dependenciesSha256
  const trusted = dependencies?.data && (!expected || createHash('sha256').update(dependencies.text).digest('hex') === expected)
  const links = packageRelationships(assets, trusted ? dependencies.data : null, archive)
  let cleanup = 'not-eligible'
  if (['unity-project', 'unity-upm', 'unreal-project'].includes(format)) cleanup = 'protected'
  else if (isOriginalArchiveFormat(format)) cleanup = 'eligible-for-archive'
  else if (expected && trusted && cleanupEligibility(format, assets, dependencies.data.dependencies) === 'requires-review') {
    cleanup = 'requires-review'
  }

  return asset => describeRecovery(asset, links.get(asset) ?? [], cleanup)
}

function describeRecovery(asset, links, cleanup) {
  const raw = asset.artifact
  const products = [raw, ...(asset.exports ?? [])].filter(Boolean)
  const successful = products.filter(product => ready.has(product.status) && recordedFile(product.path, product.sha256))
  const nativeCopy = recordedFile(asset.output, asset.hash) || raw?.status === 'extracted' && !isChunk(raw.role) &&
    recordedFile(raw.path, raw.sha256)
  const nativeFragment = raw?.status === 'extracted' && isChunk(raw.role) && recordedFile(raw.path, raw.sha256)
  const missingDependencies = asset.status === 'missing-dependencies' ||
    links.some(({ info, target }) => !recoveredLinks.has(info.status) || info.status !== 'builtin' && !target)
  const requiresEngine = asset.status === 'requires-engine' ||
    (!nativeCopy && !successful.length && products.some(product => product.status === 'requires-engine'))
  const incomplete = Boolean(asset.collisionIssue || asset.missingLods?.length ||
    products.some(product => ['failed', 'skipped', 'unsupported', 'requires-engine'].includes(product.status)))
  const lossy = successful.some(product => product.status === 'converted' && product.issues?.length > 0)
  let fidelity = 'unknown-fidelity'
  if (missingDependencies) fidelity = 'dependencies-missing'
  else if (requiresEngine) fidelity = 'requires-engine'
  else if (nativeFragment || incomplete && successful.length) fidelity = 'partially-extracted'
  else if (lossy) fidelity = 'converted-with-limitations'
  else if (nativeCopy) fidelity = 'original-preserved'
  return {
    processing: processed.has(asset.status) ? asset.status : 'unknown',
    fidelity,
    original: asset.sourceRetired ? 'retired' : nativeCopy ? 'recorded' : nativeFragment ? 'native-fragment' : 'unverified',
    cleanup: cleanup === 'requires-review' && (!nativeCopy || missingDependencies || incomplete || lossy) ? 'not-eligible' : cleanup,
  }
}
