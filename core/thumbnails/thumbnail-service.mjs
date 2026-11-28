import { thumbnailCurrent } from './thumbnail-input.mjs'

export async function observeThumbnail(index, { id, key }, readCache) {
  const cached = await readCache()
  if (cached) return { cached }
  const job = index.jobs.latestThumbnail(id, key)
  // The job may have committed after the cache read began.
  return { cached: job?.status === 'completed' ? await readCache() : null, job }
}

export async function assetThumbnail(index, cache, id, { enqueue = false, libraryIds, verified = false } = {}) {
  const plan = index.thumbnailSource(id, libraryIds)
  if (!plan) return null
  if (plan.status !== 'ready') return { status: plan.status }
  if (!await thumbnailCurrent(plan)) return { status: 'stale' }
  const { key } = plan
  const { cached, job: existing } = await observeThumbnail(index, plan, async () => {
    const file = await cache.get(key)
    if (!file || !verified) return file
    const image = await cache.readVerified(key, index.similarity.previewDigest(plan))
    return image && { ...file, size: image.length }
  })
  if (cached) return { status: 'available', key, format: 'png', ...cached }
  const job = enqueue ? index.jobs.enqueueThumbnail(plan) : existing
  if (job && job.status !== 'completed') return { status: job.status, key, job }
  return { status: 'missing', key }
}
