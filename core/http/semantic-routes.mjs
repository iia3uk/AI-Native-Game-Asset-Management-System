import { semanticCatalog } from '../catalog/embeddings/search.mjs'
import { embeddingProvider, EmbeddingProviderError } from '../catalog/embeddings/provider.mjs'

export function semanticRoutes({ json, body, signal }) {
  const provider = embeddingProvider()
  let active

  async function handle(index, request, response, operation, libraryId) {
    const semantic = semanticCatalog(index, provider)
    if (request.method === 'GET' && !operation) return json(response, 200, semantic.status(libraryId))
    if (request.method !== 'POST' || !['build', 'search'].includes(operation)) return json(response, 404, {})
    if (active) return json(response, 409, { error: 'Дождитесь завершения текущего запроса embeddings.' })
    const run = async () => {
      const input = await body(request).catch(() => null)
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return json(response, 400, { error: 'Некорректный запрос embeddings.' })
      }
      try {
        return json(response, 200, await semantic[operation](input, { signal }))
      } catch (error) {
        if (!(error instanceof EmbeddingProviderError) || signal.aborted) throw error
        return json(response, 502, { error: error.message })
      }
    }
    active = run()
    try {
      return await active
    } finally {
      active = null
    }
  }

  return { handle, stop: () => active?.catch(() => {}) }
}
