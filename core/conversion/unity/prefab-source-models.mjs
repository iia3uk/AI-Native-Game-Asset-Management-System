import { extname } from 'node:path'
import { recordedArtifact } from '../../packages/artifact-files.mjs'

export function prefabSourceModels(receipts, sources) {
  if (!Array.isArray(receipts) || receipts.length > 128) return []
  const models = []
  for (const receipt of receipts) {
    const entry = sources.byGuid.get(receipt?.guid)
    if (entry?.kind !== 'model' || extname(entry.sourcePath).toLowerCase() !== '.fbx' ||
        !recordedArtifact({ path: entry.output, sha256: entry.hash })) continue
    const { fileIDs, triangles } = receipt
    if (!Array.isArray(fileIDs) || !fileIDs.length || fileIDs.length > 128 ||
        new Set(fileIDs).size !== fileIDs.length ||
        !fileIDs.every(id => typeof id === 'string' && /^-?[1-9]\d{0,18}$/.test(id)) ||
        !Number.isSafeInteger(triangles) || triangles <= 0) continue
    models.push({ guid: entry.id, sha256: entry.hash, fileIDs, triangles })
  }
  return models
}
