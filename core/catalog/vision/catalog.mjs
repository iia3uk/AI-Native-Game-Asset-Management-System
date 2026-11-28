import { createHash } from 'node:crypto'
import { IndexConflictError, IndexInputError } from '../../index/index-errors.mjs'
import { thumbnailCurrent } from '../../thumbnails/thumbnail-input.mjs'
import { observeThumbnail } from '../../thumbnails/thumbnail-service.mjs'

function reportView(row) {
  if (!row) return null
  const { analyzedAt, host, model, report } = row
  return { analyzedAt, host, model, ...report }
}

async function previewContext(index, id, language, libraryIds) {
  if (!['ru', 'en'].includes(language)) throw new IndexInputError('Выберите язык отчёта: ru или en.')
  const plan = index.thumbnailSource(id, libraryIds)
  if (!plan) return null
  if (plan.status !== 'ready') return { status: plan.status }
  if (!await thumbnailCurrent(plan)) return { status: 'stale' }
  const digest = index.similarity.previewDigest(plan)
  return { status: 'ready', plan, digest, row: index.previewReports.read(plan, language, digest) }
}

export async function savedPreviewReport(index, id, { language = 'ru', libraryIds } = {}) {
  const context = await previewContext(index, id, language, libraryIds)
  if (!context) return null
  const { status, row } = context
  return { status: status === 'ready' ? (row ? 'ready' : 'missing') : status, language, report: reportView(row) }
}

export function visionCatalog(index, cache, provider = index.settings.provider('vision')) {
  const providerStatus = provider.status ?? { state: provider.state }
  const confirmation = (plan, digest, language) => createHash('sha256').update(
    JSON.stringify([plan.id, plan.key, digest, provider.key, language])).digest('hex')

  return {
    async status(id, { language = 'ru' } = {}) {
      const context = await previewContext(index, id, language)
      if (!context) return null
      const { status, plan, digest, row } = context
      const result = { status, language, provider: providerStatus, report: reportView(row) }
      if (status !== 'ready' || provider.state !== 'ready') return result
      const { cached, job } = await observeThumbnail(index, plan, async () => {
        const currentDigest = index.similarity.previewDigest(plan)
        return await cache.readVerified(plan.key, currentDigest) ? { digest: currentDigest } : null
      })
      if (cached) {
        const report = cached.digest === digest ? result.report :
          reportView(index.previewReports.read(plan, language, cached.digest))
        return { ...result, report, preview: 'available',
          confirmation: provider.remote ? confirmation(plan, cached.digest, language) : undefined }
      }
      return { ...result, preview: ['pending', 'running', 'failed'].includes(job?.status) ? job.status : 'missing' }
    },

    async analyze(id, input, { signal } = {}) {
      const { language = 'ru', allowRemote, refresh, confirmation: token } = input
      if ((allowRemote !== undefined && typeof allowRemote !== 'boolean') ||
          (refresh !== undefined && typeof refresh !== 'boolean') ||
          (token !== undefined && (typeof token !== 'string' || !/^[a-f\d]{64}$/.test(token)))) {
        throw new IndexInputError('Некорректные параметры AI-анализа.')
      }
      const context = await previewContext(index, id, language)
      if (!context) return null
      const { status, plan, digest, row } = context
      if (status !== 'ready') throw new IndexConflictError('Исходник или его миниатюра недоступны.')
      if (row && !refresh && (provider.state !== 'ready' || row.providerKey === provider.key)) {
        return { language, report: reportView(row), reused: true }
      }
      if (provider.state !== 'ready') throw new IndexConflictError('Настройте провайдер AI-анализа.')
      if (provider.remote && (allowRemote !== true || token !== confirmation(plan, digest, language))) {
        throw new IndexConflictError('Подтвердите отправку текущей миниатюры внешнему провайдеру.')
      }
      const image = await cache.readVerified(plan.key, digest)
      if (!image) throw new IndexConflictError('Подготовьте проверенную миниатюру.')
      const current = await previewContext(index, id, language)
      if (current?.plan?.key !== plan.key || current.plan.path !== plan.path || current.digest !== digest) {
        throw new IndexConflictError('Миниатюра изменилась. Обновите карточку ассета.')
      }
      const result = await provider.analyze(image, language, { signal })
      signal?.throwIfAborted()
      const saved = await thumbnailCurrent(plan) && index.previewReports.save(plan, language, digest, provider, result)
      if (!saved) throw new IndexConflictError('Ассет изменился во время анализа. Обновите карточку ассета.')
      return { language, report: reportView(saved), reused: false }
    },
  }
}
