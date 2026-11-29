import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { checkedPath } from '../../../files/asset-files.mjs'
import { readVerifiedFile } from '../../../files/read-verified.mjs'
import { IndexConflictError } from '../../../index/index-errors.mjs'
import { verifyExportDestination } from '../../../packages/export/plan.mjs'

export async function copyHandoffMedia(stage, files, signal) {
  for (const { root, file, sourcePath, path, sha256 } of files) {
    signal.throwIfAborted()
    await verifyExportDestination(stage)
    const temporary = join(stage.path, path)
    const parent = dirname(temporary)
    await mkdir(parent, { recursive: true })
    if (!await checkedPath(stage.path, parent)) {
      throw new IndexConflictError('Папка подготовки файлов изменилась.', { code: 'project-handoff-stale' })
    }
    const changed = () => new IndexConflictError('Не удалось подтвердить SHA-256 файла ' + sourcePath + '.', {
      code: 'project-handoff-hash', details: { path: sourcePath },
    })
    const verified = await readVerifiedFile(root, file, { temporary, signal, changed })
    if (verified.hash !== sha256) throw changed()
  }
}
