import { readSync } from 'node:fs'
import { parentPort, workerData } from 'node:worker_threads'
import hdf5 from 'h5wasm'

const signature = Buffer.from('894844460d0a1a0a', 'hex')

function dataset(project, name, limit, required = false) {
  const entry = project.get(name)
  if (!entry && !required) return null
  const metadata = entry?.metadata
  const size = metadata?.shape?.[0]
  if (metadata?.shape?.length !== 1 || metadata.type !== 0 || metadata.size !== 1 ||
      !Number.isSafeInteger(size) || size < 1 || size > limit ||
      metadata.chunks?.some(size => size > 4 * 1024 ** 2)) throw new Error('painter-project-layout')
  return entry
}

async function inspect() {
  const { FS } = await hdf5.ready
  const bytes = Buffer.allocUnsafe(workerData.size)
  let offset = 0
  while (offset < bytes.length) {
    const read = readSync(workerData.handle, bytes, offset, Math.min(4 * 1024 ** 2, bytes.length - offset), offset)
    if (!read) throw new Error('painter-project-layout')
    offset += read
  }
  if (!bytes.subarray(0, 8).equals(signature)) throw new Error('painter-project-layout')
  FS.writeFile('/project.spp', bytes, { canOwn: true })
  const project = new hdf5.File('/project.spp', 'r')
  try {
    dataset(project, '/projectsettings.ini', 1024 * 1024, true)
    const mesh = dataset(project, '/paint/scene.assbin', 128 * 1024 ** 2, true)
    const header = Buffer.from(mesh.slice([[0, Math.min(19, mesh.shape[0])]]))
    if (header.toString('ascii') !== 'ASSIMP.binary-dump.') throw new Error('painter-project-layout')
    const exportSettings = dataset(project, '/editor/exporterv2.json', 512 * 1024)
    let textureSets = []
    if (exportSettings) {
      const settings = JSON.parse(Buffer.from(exportSettings.value).toString('utf8'))
      if (Array.isArray(settings?.exportList)) textureSets = [...new Set(settings.exportList.slice(0, 128)
        .map(set => set?.rootPath).filter(name => typeof name === 'string' && name.length > 0 && name.length <= 180 &&
          !/[\x00-\x1f]/.test(name)))]
    }
    return { project: { meshBytes: mesh.shape[0], textureSets },
      ...(workerData.extract && { mesh: Uint8Array.from(mesh.value) }) }
  } finally {
    project.close()
  }
}

inspect().then(result => parentPort.postMessage(result, result.mesh ? [result.mesh.buffer] : []),
  () => parentPort.postMessage({ code: 'painter-project-layout' }))
