import { parentPort, workerData } from 'node:worker_threads'
import { inflateSync } from 'node:zlib'
import { parseUAssetStaticMesh } from '@threenative/raw-unreal'
import { unrealPackageSummary } from '../../../packages/unreal/package-summary.mjs'
import { staticMeshPreview } from '../../../conversion/unreal/raw-viewer-glb.mjs'
import { unrealSourceMedia } from '../../../conversion/unreal/source-media/payload.mjs'
import { unrealBlueprintLinks } from './blueprint-links.mjs'

function prepare() {
  const bytes = Buffer.from(workerData.bytes.buffer, workerData.bytes.byteOffset, workerData.bytes.byteLength)
  const summary = unrealPackageSummary(bytes.subarray(0, 48 * 1024), bytes.length)
  if (summary.storage !== 'editor' || summary.issue) return { code: 'unreal-open-in-editor' }
  const refs = unrealBlueprintLinks(bytes, summary.ue4)
  if (refs) return { blueprint: refs }
  const media = unrealSourceMedia(bytes)
  if (media && media.bytes.length <= 24 * 1024 ** 2) {
    return { format: media.format, bytes: media.bytes }
  }
  try {
    const model = parseUAssetStaticMesh(bytes, { zlib: (buffer, size) => {
      if (!Number.isSafeInteger(size) || size < 1 || size > 64 * 1024 ** 2) throw new RangeError('Unreal preview payload limit')
      return inflateSync(buffer, { maxOutputLength: size })
    } })
    const output = staticMeshPreview(model, workerData.name)
    if (output) return { format: 'glb', bytes: output }
  } catch {
    // The optional static-mesh decoder also receives non-geometry Unreal assets.
  }
  return { code: 'unreal-unsupported-preview' }
}

try {
  const result = prepare()
  if (result.bytes) {
    const payload = Buffer.allocUnsafeSlow(result.bytes.length)
    result.bytes.copy(payload)
    parentPort.postMessage({ format: result.format, bytes: payload }, [payload.buffer])
  } else parentPort.postMessage(result)
} catch {
  parentPort.postMessage({ code: 'unreal-unsupported-preview' })
}
