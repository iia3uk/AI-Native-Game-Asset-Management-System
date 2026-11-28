import { configuredOpenAiEndpoint } from '../../ai/openai-compatible.mjs'

export const embeddingDimensions = 4096
export const embeddingBatch = 64

export class EmbeddingProviderError extends Error {}

export function embeddingProvider(env = process.env) {
  const endpoint = configuredOpenAiEndpoint(env, 'ASSET_VIEWER_EMBEDDING', 'embeddings',
    { timeout: 25_000, maxResponseBytes: 8 * 1024 * 1024 })
  if (!endpoint.status) return endpoint
  const { key, status, request } = endpoint
  return {
    ...status, key, status,
    async embed(input, { signal } = {}) {
      if (!input.length || input.length > embeddingBatch) throw new TypeError('Invalid embedding batch.')
      try {
        return unpack((await request({ input, encoding_format: 'float' }, signal)).data, input.length)
      } catch {
        throw new EmbeddingProviderError('Провайдер embeddings недоступен или вернул некорректный ответ.')
      }
    },
  }
}

function unpack(data, count) {
  if (!Array.isArray(data) || data.length !== count) throw new Error('Incorrect vector count.')
  const vectors = new Array(count)
  const dimensions = data[0]?.embedding?.length
  for (const entry of data) {
    const { index, embedding } = entry ?? {}
    if (!Number.isInteger(index) || index < 0 || index >= count || vectors[index] ||
        !Array.isArray(embedding) || embedding.length !== dimensions || !dimensions ||
        dimensions > embeddingDimensions || !embedding.every(Number.isFinite)) throw new Error('Invalid embedding.')
    const scale = embedding.reduce((maximum, value) => Math.max(maximum, Math.abs(value)), 0)
    if (!scale) throw new Error('Empty embedding.')
    const norm = Math.sqrt(embedding.reduce((sum, value) => sum + (value / scale) ** 2, 0))
    const vector = Buffer.alloc(dimensions * 4)
    embedding.forEach((value, dimension) => vector.writeFloatLE((value / scale) / norm, dimension * 4))
    vectors[index] = vector
  }
  return vectors
}
