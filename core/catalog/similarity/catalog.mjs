import { IndexInputError } from '../../index/index-errors.mjs'
import { thumbnailCurrent } from '../../thumbnails/thumbnail-input.mjs'

export const similarityBatch = 64

export function queueSimilarity(index, { libraryId, after = 0, limit = similarityBatch, kind = 'all', assetFilter }, automation = false) {
  if (limit > similarityBatch) throw new IndexInputError('За раз можно обработать до ' + similarityBatch + ' файлов.')
  const batch = index.similarity.batch(libraryId, after, limit, kind, assetFilter)
  const plans = batch.map(({ id }) => index.thumbnailSource(id) ?? { status: 'unavailable' })
  const { examined, jobIds, existingIds } = index.jobs.enqueueThumbnailBatch(plans,
    { withinTransaction: automation, adopt: automation })
  const waiting = examined < batch.length
  const nextCursor = waiting || batch.length === limit ? batch[examined - 1]?.cursor ?? after : null
  return { queued: jobIds.length, jobIds, skipped: examined - jobIds.length, waiting, nextCursor,
    ...(automation && { existingIds }) }
}

export async function similarAssets(index, id, options = {}) {
  const plan = index.thumbnailSource(id, options.libraryIds)
  if (!plan) return null
  if (plan.status !== 'ready') return { status: plan.status, matches: [] }
  if (!await thumbnailCurrent(plan)) return { status: 'stale', matches: [] }
  if (!index.similarity.fresh(plan)) return { status: 'unindexed', matches: [] }
  return index.similarity.similar(id, options)
}
