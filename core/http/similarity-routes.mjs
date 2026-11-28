import { queueSimilarity, similarAssets } from '../catalog/similarity/catalog.mjs'
import { IndexInputError } from '../index/index-errors.mjs'

export async function similarityRoute(index, request, response, action, params, { json, body, wake }) {
  const libraryId = params.get('library') || undefined
  if (request.method === 'GET') {
    if (!action) return json(response, 200, { ...index.similarity.coverage(libraryId), active: index.jobs.activeThumbnails(libraryId) })
    const mode = params.get('mode') ?? 'bytes'
    const options = { libraryId, mode, limit: Number(params.get('limit') ?? 20), offset: Number(params.get('offset') ?? 0) }
    if (action === 'groups') return json(response, 200, index.similarity.groups(options))
    if (action === 'members') return json(response, 200, index.similarity.members({
      ...options, key: params.get('key'), kind: params.get('kind') ?? '',
    }))
  }
  if (request.method === 'POST' && action === 'build') {
    const input = await body(request).catch(() => null)
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new IndexInputError('Некорректный запрос.')
    const batch = queueSimilarity(index, input)
    if (batch.queued) wake()
    return json(response, 200, batch)
  }
  return json(response, 404, { error: 'Маршрут отсутствует.' })
}

export async function similarAssetRoute(index, response, id, params, json) {
  const result = await similarAssets(index, id, {
    libraryId: params.get('library') || undefined, limit: Number(params.get('limit') ?? 12),
  })
  return json(response, result ? 200 : 404, result ?? { error: 'Файл не найден.' })
}
