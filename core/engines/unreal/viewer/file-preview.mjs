import { Worker } from 'node:worker_threads'
import { fileInfo } from '../../../files/asset-files.mjs'
import { readVerifiedFile } from '../../../files/read-verified.mjs'

const maxInput = 48 * 1024 ** 2
let pending = 0
const contentTypes = { glb: 'model/gltf-binary', png: 'image/png', wav: 'audio/wav' }

async function prepare(root, asset, signal) {
  const file = await fileInfo(root, asset.path)
  if (!file) return { code: 'unreal-unsupported-preview' }
  if (file.info.size > maxInput) return { code: 'unreal-preview-limit' }
  if (pending >= 2) return { code: 'unreal-preview-busy' }
  pending++
  let worker, timer, stop
  try {
    const { prefix } = await readVerifiedFile(root, file, { capture: file.info.size, signal,
      changed: () => new Error('Unreal source changed while reading the preview') })
    signal.throwIfAborted()
    worker = new Worker(new URL('./file-worker.mjs', import.meta.url), {
      workerData: { bytes: prefix, name: asset.name }, transferList: [prefix.buffer],
      resourceLimits: { maxOldGenerationSizeMb: 128, stackSizeMb: 4 },
    })
    return await new Promise(resolve => {
      stop = () => resolve({ code: 'unreal-unsupported-preview' })
      timer = setTimeout(stop, 15_000)
      signal.addEventListener('abort', stop, { once: true })
      worker.once('message', resolve)
      worker.once('error', stop)
      worker.once('exit', stop)
    })
  } catch {
    return { code: 'unreal-unsupported-preview' }
  } finally {
    clearTimeout(timer)
    if (stop) signal.removeEventListener('abort', stop)
    await worker?.terminate()
    pending--
  }
}

export async function serveUnrealPreview(root, asset, response, json) {
  const abort = new AbortController()
  response.once('close', () => abort.abort())
  const { format, bytes, ...result } = await prepare(root, asset, abort.signal)
  if (response.destroyed) return
  if (!contentTypes[format] || !bytes) return json(response, 200, result)
  response.writeHead(200, { 'Content-Type': contentTypes[format], 'Content-Length': bytes.length, 'Cache-Control': 'no-store' })
  response.end(bytes)
}
