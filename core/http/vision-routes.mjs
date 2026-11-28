import { visionCatalog } from '../catalog/vision/catalog.mjs'
import { visionProvider, VisionProviderError } from '../catalog/vision/provider.mjs'

export function visionRoutes(cache, { json, body, signal }) {
  const provider = visionProvider()
  let active

  async function handle(index, request, response, id, params) {
    const vision = visionCatalog(index, cache, provider)
    const send = result => json(response, result ? 200 : 404, result ?? { error: 'Ассет недоступен.' })
    if (request.method === 'GET') return send(await vision.status(id, { language: params.get('language') ?? undefined }))
    if (active) return json(response, 409, { error: 'Дождитесь завершения текущего AI-анализа.' })
    active = (async () => {
      const input = await body(request).catch(() => null)
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return json(response, 400, { error: 'Некорректный запрос AI-анализа.' })
      }
      try {
        return send(await vision.analyze(id, input, { signal }))
      } catch (error) {
        if (!(error instanceof VisionProviderError) || signal.aborted) throw error
        return json(response, 502, { error: error.message })
      }
    })()
    try {
      return await active
    } finally {
      active = null
    }
  }

  return { handle, stop: () => active?.catch(() => {}) }
}
