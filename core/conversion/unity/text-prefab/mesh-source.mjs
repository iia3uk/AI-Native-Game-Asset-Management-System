import { referencedUnityText } from './documents.mjs'
import { readTextMesh } from './mesh.mjs'

export async function readReferencedTextMesh(root, sources, mesh, signal, options) {
  const issue = 'unity-prefab-mesh-reference'
  const text = await referencedUnityText(root, sources, mesh, '.asset', issue, signal)
  return readTextMesh(text, mesh.fileID, signal, options)
}
