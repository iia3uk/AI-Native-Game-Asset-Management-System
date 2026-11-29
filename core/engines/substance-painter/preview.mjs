import { inspectPainterProject } from './inspect.mjs'
import { convertPainterMesh, locatePainterMeshTools } from './native-mesh.mjs'

let queue = Promise.resolve()
let pending = 0

export async function servePainterProject(root, file, response, json, preview) {
  if (pending >= 4) return json(response, 200, { code: 'painter-project-busy' })
  pending++
  const cancel = new AbortController()
  response.once('close', () => cancel.abort())
  const signal = cancel.signal
  const operation = queue.then(async () => {
    if (signal.aborted) return
    const tools = preview && await locatePainterMeshTools().catch(() => null)
    const { mesh, ...result } = await inspectPainterProject(root, file.path, signal, Boolean(tools)).catch(error => {
      if (signal.aborted) return {}
      throw error
    })
    if (response.destroyed) return
    const bytes = tools && mesh && await convertPainterMesh(tools, mesh, signal).catch(() => null)
    if (response.destroyed) return
    if (!bytes) return json(response, 200, result)
    const summary = { ...result.project, textureSets: result.project.textureSets.slice(0, 8).map(name => name.slice(0, 100)) }
    response.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Content-Length': bytes.length, 'Cache-Control': 'no-store',
      'X-Asset-Viewer-Painter': Buffer.from(JSON.stringify(summary)).toString('base64') })
    response.end(bytes)
  })
  queue = operation.catch(() => {})
  try {
    await operation
  } finally {
    pending--
  }
}
