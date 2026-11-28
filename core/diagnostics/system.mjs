import { lstat, statfs } from 'node:fs/promises'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import packageInfo from '../../package.json' with { type: 'json' }
import { locateBundleWorker } from '../engines/unity/bundle/run.mjs'
import { locateUnrealDecoder } from '../engines/unreal/decoder/run.mjs'

export async function indexFile(path) {
  try {
    const file = await lstat(path)
    return file.isFile() ? { state: 'present', bytes: file.size } : { state: 'unavailable' }
  } catch (error) {
    return { state: error.code === 'ENOENT' ? 'missing' : 'unavailable' }
  }
}

async function decoder(locate) {
  try {
    const path = await locate()
    return path ? 'found' : 'missing'
  } catch {
    return 'invalid'
  }
}

export async function systemStatus(paths, cache) {
  const [index, wal, disk, thumbnails, unity, unreal, startupLog] = await Promise.all([
    indexFile(paths.database), indexFile(paths.database + '-wal'), statfs(paths.data).catch(() => null), cache.usage().catch(() => null),
    decoder(locateBundleWorker), decoder(locateUnrealDecoder), indexFile(join(paths.logs, 'desktop-error.log')),
  ])
  return { runtime: { version: packageInfo.version, node: process.versions.node, electron: process.versions.electron,
    platform: process.platform, arch: process.arch }, paths: { data: paths.data, logs: paths.logs },
    index: { ...index, walBytes: wal.bytes }, decoders: { unity, unreal }, thumbnails,
    diskBytes: disk ? disk.bavail * disk.bsize : null, startupLog: startupLog.state === 'present' }
}

export async function checkIndex(path, signal) {
  signal.throwIfAborted()
  const { state } = await indexFile(path)
  if (state !== 'present') return { state }
  signal.throwIfAborted()
  const worker = new Worker(new URL('./check-index.mjs', import.meta.url), { workerData: path })
  const stop = AbortSignal.any([signal, AbortSignal.timeout(30_000)])
  try {
    return await new Promise(resolve => {
      const cancel = () => resolve({ state: 'timeout' })
      stop.addEventListener('abort', cancel, { once: true })
      worker.once('message', result => { stop.removeEventListener('abort', cancel); resolve(result) })
      worker.once('error', () => { stop.removeEventListener('abort', cancel); resolve({ state: 'unavailable' }) })
      worker.once('exit', () => { stop.removeEventListener('abort', cancel); resolve({ state: 'unavailable' }) })
      if (stop.aborted) cancel()
    })
  } finally {
    await worker.terminate()
  }
}
