import { DatabaseSync } from 'node:sqlite'
import { dialog, ipcMain } from 'electron'
import { folderPath } from '../../core/files/asset-files.mjs'
import { IndexConflictError, IndexInputError } from '../../core/index/index-errors.mjs'
import { originalArchiveContext } from '../../core/packages/archive/source.mjs'
import { publishOriginalArchive } from '../../core/packages/archive/publish.mjs'
import { verifyOriginalArchive } from '../../core/packages/archive/verify.mjs'
import { PackageStorage } from '../../core/packages/storage/registry.mjs'
import { ProcessingJobs } from '../../core/processing/processing-jobs.mjs'

const validId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i

export function bindPackageArchive({ window, origin, paths }) {
  let busy = false
  ipcMain.handle('asset-viewer:archive-source', async (event, id, action) => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame ||
        !event.senderFrame?.url.startsWith(origin + '/') || typeof id !== 'string' || !validId.test(id) ||
        !['save', 'verify'].includes(action)) return { status: 'unavailable' }
    if (busy) return { status: 'busy' }
    busy = true
    try {
      const { job, source, roots } = readJob(id)
      const context = await originalArchiveContext(paths.imports, job, source)
      const saving = action === 'save'
      const picked = await dialog.showOpenDialog(window, {
        title: saving ? 'Выберите папку для архива исходников' : 'Выберите папку Archive с файлом archive.json',
        properties: ['openDirectory'],
      })
      if (picked.canceled || !picked.filePaths[0]) return { status: 'cancelled' }
      const signal = AbortSignal.timeout(10 * 60_000)
      const result = saving ? await publishOriginalArchive(context, picked.filePaths[0], roots, signal) :
        await verifyOriginalArchive(context, await folderPath(picked.filePaths[0]), signal)
      return { status: saving ? 'saved' : 'verified', ...result }
    } catch (error) {
      if (error instanceof IndexInputError || error instanceof IndexConflictError) return { status: 'failed', message: error.message }
      console.error('Package archive:', error.code ?? error.name)
      return { status: 'failed' }
    } finally { busy = false }
  })

  function readJob(id) {
    const db = new DatabaseSync(paths.database, { readOnly: true })
    try {
      db.exec('PRAGMA busy_timeout=4000')
      const jobs = new ProcessingJobs(db)
      const job = jobs.get(id)
      if (job?.type !== 'package-import' || job.status !== 'completed') {
        throw new IndexInputError('Дождитесь завершения импорта.')
      }
      const libraryRoots = db.prepare('SELECT root FROM libraries').all().map(({ root }) => root)
      const roots = [paths.data, paths.cache, paths.config, ...new PackageStorage(db).paths(), ...libraryRoots]
      return { job, source: jobs.importSource(id), roots }
    } finally { db.close() }
  }
}
