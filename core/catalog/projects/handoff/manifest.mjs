import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { IndexInputError } from '../../../index/index-errors.mjs'

export const handoffManifestName = 'asset-viewer-handoff.json'
export const handoffManifestLimit = 16 * 1024 ** 2

export async function writeHandoffManifest(directory, manifest, signal) {
  const hasMeshColliders = manifest.entries.some(entry => entry.defold?.shapes?.some(shape => shape.type === 'mesh'))
  const bytes = Buffer.from(JSON.stringify(manifest, null, hasMeshColliders ? 0 : 2) + '\n')
  if (bytes.length > handoffManifestLimit) {
    throw new IndexInputError('Превышен лимит отчёта передачи файлов.', { code: 'project-handoff-size' })
  }
  await writeFile(join(directory, handoffManifestName), bytes, { flag: 'wx', signal })
}
