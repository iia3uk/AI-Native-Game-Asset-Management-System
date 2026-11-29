import { open } from 'node:fs/promises'
import { Worker } from 'node:worker_threads'
import { checkedPath, fileInfo } from '../../files/asset-files.mjs'
import { sameSource } from '../../files/hash.mjs'

const inputLimit = 256 * 1024 ** 2
let active = false

export async function inspectPainterProject(root, path, signal, extract = false) {
  const file = await fileInfo(root, path)
  if (!file) return { code: 'painter-project-unavailable' }
  if (file.info.size > inputLimit) return { code: 'painter-project-limit' }
  if (active) return { code: 'painter-project-busy' }
  active = true
  let handle, worker, stop, timer
  try {
    handle = await open(file.path, 'r')
    if (!sameSource(file.info, await handle.stat()) || !await checkedPath(root, file.path)) {
      return { code: 'painter-project-changed' }
    }
    signal?.throwIfAborted()
    worker = new Worker(new URL('./worker.mjs', import.meta.url), {
      workerData: { handle: handle.fd, size: file.info.size, extract },
      resourceLimits: { maxOldGenerationSizeMb: 96, stackSizeMb: 4 },
    })
    const result = await new Promise(resolve => {
      const fail = () => resolve({ code: 'painter-project-unavailable' })
      stop = fail
      timer = setTimeout(fail, 15_000)
      signal?.addEventListener('abort', stop, { once: true })
      worker.once('message', resolve)
      worker.once('error', fail)
      worker.once('exit', fail)
    })
    if (!sameSource(file.info, await handle.stat()) || !await checkedPath(root, file.path)) {
      return { code: 'painter-project-changed' }
    }
    return result
  } finally {
    clearTimeout(timer)
    if (stop) signal?.removeEventListener('abort', stop)
    await worker?.terminate()
    await handle?.close()
    active = false
  }
}
