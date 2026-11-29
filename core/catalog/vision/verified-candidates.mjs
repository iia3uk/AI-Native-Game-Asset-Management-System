import { thumbnailCurrent } from '../../thumbnails/thumbnail-input.mjs'
import { visualReportTerms } from './search-terms.mjs'

async function verified(index, { asset, visual }, scope) {
  const plan = index.thumbnailSource(asset.id, scope)
  if (plan?.key !== visual.key || plan.hash !== asset.hash || index.similarity.previewDigest(plan) !== visual.digest ||
      !await thumbnailCurrent(plan)) return false
  const current = index.thumbnailSource(asset.id, scope)
  if (current?.key !== plan.key || current.path !== plan.path || current.root !== plan.root ||
      index.similarity.previewDigest(current) !== visual.digest) return false
  const row = index.previewReports.read(current, visual.language, visual.digest)
  return row?.analyzedAt === visual.analyzedAt && row.providerKey === visual.providerKey &&
    row.model === visual.model && visualReportTerms(row.report) === visual.terms
}

export async function verifiedVisualCandidates(index, records, scope, signal) {
  const matches = []
  const width = 12
  for (let start = 0; start < records.length; start += width) {
    signal?.throwIfAborted()
    const batch = records.slice(start, start + width)
    const checks = await Promise.all(batch.map(record => verified(index, record, scope)))
    matches.push(...batch.filter((_, offset) => checks[offset]))
  }
  signal?.throwIfAborted()
  return matches
}
