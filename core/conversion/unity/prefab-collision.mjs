import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { prefabCollisionDocument } from '../../engines/unity/bridge/prefab-collision.mjs'

export async function savePrefabCollision(entry, model, collision, scratch, store, signal) {
  if (collision == null || model.unityGUID !== entry.id) return null
  if (collision.status === 'none' && Array.isArray(collision.shapes) && !collision.shapes.length) return null
  const document = prefabCollisionDocument(entry, model, collision)
  if (!document) return note(entry)
  if (document.status === 'partial') entry.collisionIssue = 'unity-prefab-collision-partial'
  const data = JSON.stringify(document, null, 2) + '\n'
  const bytes = Buffer.byteLength(data)
  if (await store.preflight(bytes)) return note(entry)
  const path = join(scratch, 'prefab-collision-' + entry.id + '.json')
  await writeFile(path, data, { flag: 'wx', signal })
  const artifact = await store.save('Metadata/' + entry.id + '/prefab-collision.json', { path, info: { size: bytes } },
    { format: 'json', role: 'collision-shapes', method: 'unity-prefab-collision', status: 'converted',
      shapes: document.shapes.length })
  return artifact.path ? artifact : note(entry)
}

function note(entry) {
  entry.collisionIssue = 'unity-prefab-collision-unavailable'
  if (!entry.issues.includes('unity-prefab-collision-unavailable')) entry.issues.push('unity-prefab-collision-unavailable')
  return null
}
