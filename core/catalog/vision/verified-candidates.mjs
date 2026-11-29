import { thumbnailCurrent } from '../../thumbnails/thumbnail-input.mjs'
import { visualReportTerms } from './search-terms.mjs'

export async function verifyVisualCandidate(index, { asset, visual }, scope, signal) {
  signal?.throwIfAborted()
  const plan = index.thumbnailSource(asset.id, scope)
  if (plan?.key !== visual.key || plan.hash !== asset.hash || index.similarity.previewDigest(plan) !== visual.digest ||
      !await thumbnailCurrent(plan)) return false
  signal?.throwIfAborted()
  const current = index.thumbnailSource(asset.id, scope)
  if (current?.key !== plan.key || current.path !== plan.path || current.root !== plan.root ||
      index.similarity.previewDigest(current) !== visual.digest) return false
  const row = index.previewReports.read(current, visual.language, visual.digest)
  return row?.analyzedAt === visual.analyzedAt && row.providerKey === visual.providerKey &&
    row.model === visual.model && visualReportTerms(row.report) === visual.terms
}
