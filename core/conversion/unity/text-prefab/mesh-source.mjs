import { requirePrefab, verifiedUnityText } from './documents.mjs'
import { readTextMesh } from './mesh.mjs'

export async function readReferencedTextMesh(root, sources, mesh, signal) {
  const issue = 'unity-prefab-mesh-reference'
  const entry = sources.get(mesh?.guid)
  requirePrefab(entry?.output && entry.fileIDs.includes(mesh.fileID) && /\.asset$/i.test(entry.sourcePath), issue)
  const text = await verifiedUnityText(root, entry, signal)
  requirePrefab(text, issue)
  return readTextMesh(text, mesh.fileID, signal)
}
