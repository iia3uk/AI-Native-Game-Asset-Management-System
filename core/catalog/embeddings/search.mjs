import { createHash } from 'node:crypto'
import { IndexInputError } from '../../index/index-errors.mjs'
import { smartQuery } from '../intelligence/query.mjs'
import { embeddingDocument } from './document.mjs'
import { embeddingBatch, EmbeddingProviderError } from './provider.mjs'

export function semanticCatalog(index, provider = index.settings.provider('embedding'), { bindConfirmation = false } = {}) {
  function library(id) {
    if (typeof id !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(id) ||
        !index.vectors.hasLibrary(id)) throw new IndexInputError('Выберите подключённую библиотеку для семантического поиска.')
    return id
  }

  const confirmation = libraryId => createHash('sha256').update(JSON.stringify([provider.key, libraryId])).digest('hex')

  function authorize(flag, token, libraryId) {
    if (provider.remote && (flag !== true || (bindConfirmation && token !== confirmation(libraryId)))) {
      throw new IndexInputError('Подтвердите отправку данных внешнему провайдеру embeddings.')
    }
  }

  function status(libraryId) {
    return {
      provider: provider.status ?? { state: provider.state },
      coverage: libraryId && provider.key ? index.vectors.coverage(library(libraryId), provider.key) : null,
      batchSize: embeddingBatch,
      ...(provider.remote && bindConfirmation && libraryId && { confirmation: confirmation(libraryId) }),
    }
  }

  async function build({ libraryId, limit = embeddingBatch, allowRemote, confirmation: token } = {}, { signal } = {}) {
    library(libraryId)
    if (!provider.key) throw new IndexInputError('Настройте провайдера embeddings.')
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > embeddingBatch) {
      throw new IndexInputError('Размер пачки должен быть от 1 до ' + embeddingBatch + '.')
    }
    authorize(allowRemote, token, libraryId)
    const documents = index.vectors.pending(libraryId, provider.key, limit)
    if (!documents.length) return { written: 0, ...status(libraryId) }
    const texts = documents.map(({ name, profile, key }) => {
      const document = embeddingDocument(name, JSON.parse(profile))
      if (document.key !== key) throw new Error('Embedding document signature mismatch.')
      return document.text
    })
    const vectors = await provider.embed(texts, { signal })
    signal?.throwIfAborted()
    const written = index.vectors.save(libraryId, provider.key, documents, vectors)
    if (!index.vectors.hasLibrary(libraryId)) {
      throw new IndexInputError('Библиотека была отключена во время индексации.')
    }
    return { written, ...status(libraryId) }
  }

  async function search({ q, libraryId, kind, limit = 50, allowRemote, confirmation: token } = {}, { signal } = {}) {
    library(libraryId)
    if (typeof q !== 'string' || !q.trim()) throw new IndexInputError('Введите запрос для семантического поиска.')
    const lexicalSearch = (size = limit) => index.search({ q, kind, libraryId, limit: size, mode: 'smart' })
    let page = lexicalSearch()
    const info = status(libraryId)
    const offline = (reason, diagnostics = {}) => ({ ...page, semantic: { ...info, used: false, reason, ...diagnostics } })
    if (!provider.key) return offline(provider.state)
    if (!info.coverage.indexed) return offline('empty')
    authorize(allowRemote, token, libraryId)
    let query
    try {
      const result = await provider.embed([q.trim()], { signal })
      query = result[0]
    } catch (error) {
      if (!(error instanceof EmbeddingProviderError) || signal?.aborted) throw error
      page = lexicalSearch()
      return offline('provider-error')
    }
    signal?.throwIfAborted()
    const { triangles } = smartQuery(q)
    const { matches, compared, incompatible, truncated } = index.vectors.rank({
      libraryId, kind, triangles, providerKey: provider.key, query, limit: 100,
    })
    const diagnostics = { compared, incompatible, truncated }
    if (!compared) {
      page = lexicalSearch()
      return offline(incompatible ? 'dimensions' : 'filtered', diagnostics)
    }
    // Refresh lexical hits after the provider call so changed or disconnected assets cannot leak into the response.
    const lexical = lexicalSearch(100).assets
    const hits = new Map()
    for (const [rank, { id }] of matches.entries()) hits.set(id, 1 / (60 + rank + 1))
    for (const [rank, { id }] of lexical.entries()) hits.set(id, (hits.get(id) ?? 0) + 1 / (60 + rank + 1))
    const assets = [...hits].sort((left, right) => right[1] - left[1]).slice(0, limit).map(([id]) => {
      const { root, generation, ...asset } = index.asset(id)
      return asset
    })
    return { assets, nextOffset: null, semantic: { ...info, used: true, ...diagnostics } }
  }

  return { status, build, search }
}
