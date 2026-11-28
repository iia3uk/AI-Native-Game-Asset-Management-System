import { createHash } from 'node:crypto'

export const embeddingDimensions = 4096
export const embeddingBatch = 64
const maxResponseBytes = 8 * 1024 * 1024
const loopback = new Set(['127.0.0.1', '[::1]', 'localhost'])

export class EmbeddingProviderError extends Error {}

export function embeddingProvider(env = process.env) {
  const base = env.ASSET_VIEWER_EMBEDDING_URL?.trim()
  const model = env.ASSET_VIEWER_EMBEDDING_MODEL?.trim()
  if (!base && !model) return { state: 'disabled' }
  const apiKey = env.ASSET_VIEWER_EMBEDDING_API_KEY
  const revision = env.ASSET_VIEWER_EMBEDDING_REVISION?.trim() ?? ''
  let url
  try {
    url = new URL(base)
  } catch {
    return { state: 'invalid' }
  }
  const remote = !loopback.has(url.hostname)
  if (url.username || url.password || url.search || url.hash || base.length > 2048 ||
    !(url.protocol === 'https:' || (url.protocol === 'http:' && !remote)) ||
    !model || model.length > 160 || /[\x00-\x1f\x7f]/.test(model) ||
    revision.length > 160 || (apiKey && !/^[\x21-\x7e]{1,4096}$/.test(apiKey))) return { state: 'invalid' }

  if (url.protocol === 'http:' && url.hostname === 'localhost') url.hostname = '127.0.0.1'
  url.pathname = url.pathname.replace(/\/+$/, '') + '/embeddings'
  const status = { state: 'ready', host: url.host, model, remote }
  const key = createHash('sha256').update(JSON.stringify([url.href, model, revision])).digest('hex')
  return {
    ...status, key, status,
    async embed(input, { signal } = {}) {
      if (!input.length || input.length > embeddingBatch) throw new TypeError('Invalid embedding batch.')
      try {
        const deadline = AbortSignal.timeout(25_000)
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(apiKey && { Authorization: 'Bearer ' + apiKey }) },
          body: JSON.stringify({ model, input, encoding_format: 'float' }),
          signal: signal ? AbortSignal.any([deadline, signal]) : deadline,
          redirect: 'error',
        })
        if (!response.ok) {
          await response.body?.cancel()
          throw new Error('Provider rejected request.')
        }
        return unpack((await responseJson(response)).data, input.length)
      } catch {
        throw new EmbeddingProviderError('Провайдер embeddings недоступен или вернул некорректный ответ.')
      }
    },
  }
}

async function responseJson(response) {
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > maxResponseBytes) throw new Error('Provider response exceeds size limit.')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks, size).toString('utf8'))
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
