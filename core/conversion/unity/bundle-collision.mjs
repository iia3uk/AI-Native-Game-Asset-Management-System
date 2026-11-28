import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function saveBundleCollision(entry, id, collision, stage, store, { method, converterVersion }, signal) {
  const data = JSON.stringify({ version: 1, member: entry.member, pathId: entry.pathId,
    axisOrder: 'Unity XYZ', lengthUnit: 'm', ...collision }, null, 2) + '\n'
  const bytes = Buffer.byteLength(data)
  const issue = await store.preflight(bytes)
  const details = { format: 'json', role: 'collision-shapes', method: method + '-collision', converterVersion }
  if (issue) return { ...details, status: 'failed', issue }
  const path = join(stage, 'collision-' + id + '.json')
  await writeFile(path, data, { flag: 'wx', signal })
  return store.save('Metadata/' + id + '/collision.json', { path, info: { size: bytes } },
    { ...details, status: 'converted', shapes: collision.shapes.length })
}
