import { AssetIndex } from '../index/asset-index.mjs'
import { checkIndex, indexFile, systemStatus } from '../diagnostics/system.mjs'

export function diagnosticsRoutes(paths, cache, { json, signal }) {
  let active
  let status

  async function handle(request, response, action) {
    if (request.method === 'GET' && !action) {
      status ??= systemStatus(paths, cache).finally(() => { status = null })
      return json(response, 200, await status)
    }
    if (request.method !== 'POST' || !['check', 'backup'].includes(action)) return json(response, 404, {})
    if (active) return json(response, 409, { error: 'Дождитесь завершения текущей операции с индексом.' })
    active = action === 'check' ? checkIndex(paths.database, signal) : backup()
    try {
      const result = await active
      return json(response, result.error ? 409 : 200, result)
    } finally {
      active = null
    }
  }

  async function backup() {
    const { state } = await indexFile(paths.database)
    if (state !== 'present') return { error: 'Индекс для резервного копирования недоступен.' }
    let index
    try {
      signal.throwIfAborted()
      index = new AssetIndex(paths.database, { readOnly: true })
      return { path: await index.backup(paths.backups) }
    } catch {
      return { error: 'Не удалось создать резервную копию. Проверьте состояние индекса и свободное место.' }
    } finally {
      await index?.close()
    }
  }

  return { handle, stop: () => active?.catch(() => {}) }
}
