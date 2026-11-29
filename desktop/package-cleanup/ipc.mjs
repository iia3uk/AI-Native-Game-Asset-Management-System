import { realpath } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { dialog, ipcMain, shell } from 'electron'
import { pathKey } from '../../core/files/asset-files.mjs'
import { migrate } from '../../core/index/index-schema.mjs'
import { cleanupHistory, cleanupHistoryFiles } from '../../core/packages/cleanup/history.mjs'
import { planPackageCleanup } from '../../core/packages/cleanup/plan.mjs'
import { recoverCleanupOperations, runCleanupOperation } from '../../core/packages/cleanup/journal.mjs'
import { exportPackageResult } from '../../core/packages/export/publish.mjs'
import { FolderRuns } from '../../core/packages/folder-processing/state.mjs'
import { readPackageResult } from '../../core/packages/manifest-page.mjs'
import { PackageStorage } from '../../core/packages/storage/registry.mjs'
import { sameStorageDirectory } from '../../core/packages/storage/shared.mjs'
import { ProcessingJobs } from '../../core/processing/processing-jobs.mjs'
import { desktopDialogLocale, desktopDialogText } from '../window/dialog-language.mjs'
import { migrateCleanupPreferences } from './preferences.mjs'

const validId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i
const engines = { unity: 'Unity', unreal: 'Unreal' }

function completedJobs(jobs, ids) {
  return ids.map(id => ({ job: jobs.get(id), source: jobs.importSource(id) })).filter(({ job }) =>
    job?.status === 'completed' && job.result?.scanJobId && jobs.get(job.result.scanJobId)?.status === 'completed')
}

async function confirmRemoval(window, plan, language) {
  const locale = desktopDialogLocale(language)
  const text = desktopDialogText(locale)
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  const items = plan.files.slice(0, 5).map(({ original }) => original.path)
  if (plan.files.length > items.length) items.push(text.extraFiles(number.format(plan.files.length - items.length)))
  const size = number.format(plan.bytes / (1024 ** 2))
  return dialog.showMessageBox(window, {
    type: 'warning',
    title: text.cleanupTitle(engines[plan.engine]),
    message: text.cleanupMessage,
    detail: [
      items.join('\n'), text.cleanupSize(plan.files.length, size), text.cleanupDetail,
    ].join('\n\n'),
    buttons: [text.keep, text.recycle], defaultId: 0, cancelId: 0, noLink: true,
  })
}

export function bindPackageCleanup({ window, origin, paths, preferencesDirectory }) {
  const trusted = event => event.sender === window.webContents &&
    event.senderFrame === window.webContents.mainFrame && event.senderFrame?.url.startsWith(origin + '/')
  let busy = false
  let recovered = false
  const protectedRoots = [paths.data, paths.cache, paths.config]

  ipcMain.handle('asset-viewer:cleanup-history', (event, before) => {
    if (!trusted(event) || (before !== null && (!Number.isSafeInteger(before) || before < 1))) return null
    return readHistory(db => cleanupHistory(db, before))
  })

  ipcMain.handle('asset-viewer:cleanup-history-files', (event, id, offset) => {
    if (!trusted(event) || typeof id !== 'string' || !validId.test(id) ||
        !Number.isSafeInteger(offset) || offset < 0) return null
    return readHistory(db => cleanupHistoryFiles(db, id, offset))
  })

  function readHistory(read) {
    const db = new DatabaseSync(paths.database, { readOnly: recovered })
    try {
      db.exec('PRAGMA busy_timeout=4000')
      recover(db)
      return read(db)
    } finally { db.close() }
  }

  function recover(db) {
    if (recovered) return
    migrate(db)
    recoverCleanupOperations(db)
    recovered = true
  }

  ipcMain.handle('asset-viewer:cleanup-source', async (event, requested, language) => {
    const ids = Array.isArray(requested) ? requested : [requested]
    if (!trusted(event) || !ids.length || ids.length > 500 || ids.some(id => typeof id !== 'string' || !validId.test(id))) {
      return { status: 'unavailable' }
    }
    if (busy) return { status: 'busy' }
    return locked(async () => {
      const db = new DatabaseSync(paths.database)
      try {
        db.exec('PRAGMA busy_timeout=4000')
        const records = completedJobs(new ProcessingJobs(db), [...new Set(ids)])
        return await performCleanup(db, records, AbortSignal.timeout(10 * 60_000), {
          language, sharedRoots: new PackageStorage(db).paths(),
        })
      } finally { db.close() }
    })
  })

  ipcMain.handle('asset-viewer:cleanup-folder-run', async (event, id, action, language) => {
    if (!trusted(event) || typeof id !== 'string' || !validId.test(id) || !['offer', 'review', 'leave'].includes(action)) {
      return { status: 'unavailable' }
    }
    if (busy) return { status: 'busy' }
    return locked(async () => {
      const db = new DatabaseSync(paths.database)
      try {
        db.exec('PRAGMA busy_timeout=4000')
        const store = new FolderRuns(db)
        if (action === 'leave') return { status: store.dismissCleanup(id) ? 'cancelled' : 'unavailable' }
        const run = store.claimCleanup(id, action === 'review')
        if (!run) return { status: 'unavailable' }
        if (action === 'offer') return { status: 'requires-review' }
        const jobs = new ProcessingJobs(db)
        const signal = AbortSignal.timeout(10 * 60_000)
        const items = new Map(run.items.filter(item => item.complete).map(item => [item.jobId, item]))
        const records = completedJobs(jobs, [...items.keys()])
        const skippedExports = new Set()
        const verifyPublished = async record => {
          const id = record.job.id
          const valid = await verifyExport(run, items.get(id), record, signal)
          if (!valid) skippedExports.add(id)
          return valid
        }
        const verified = []
        for (const record of records) {
          if (!run.destination || await verifyPublished(record)) verified.push(record)
        }
        const result = await performCleanup(db, verified, signal, {
          language, sharedRoots: new PackageStorage(db).paths(), beforeTrash: run.destination ? verifyPublished : null,
        })
        if (skippedExports.size) result.skippedExports = skippedExports.size
        store.save({ ...run, cleanup: result }, 'done')
        return result
      } finally { db.close() }
    })
  })

  async function verifyExport(run, item, { job, source }, signal) {
    if (!item?.directory) return false
    try {
      if (run.options?.shared) {
        if (!sameStorageDirectory(job.result?.storage?.destination, run.destination)) return false
        const stored = await readPackageResult(paths.imports, job)
        return stored?.directory === item.directory
      }
      if (!item.reservation) return false
      const result = await exportPackageResult(paths.imports, [...protectedRoots, run.source.path], job,
        { destination: run.destination.path, processedOnly: true }, {
          signal, jobSource: source, journal: { destination: run.destination, reservation: item.reservation,
            exportJobId: item.exportJobId, verifyOnly: true },
        })
      return result?.directory === item.directory
    } catch (error) {
      signal.throwIfAborted()
      console.error('Folder export verification:', error.message)
      return false
    }
  }

  async function performCleanup(db, records, signal, { language, sharedRoots = [], beforeTrash } = {}) {
    recover(db)
    // Settings from previous releases have no authority over a removal.
    await realpath(preferencesDirectory).then(migrateCleanupPreferences).catch(error =>
      console.error('Cleanup preference migration:', error.code ?? error.name))
    const groups = { unity: new Map(), unreal: new Map() }
    const importsByOutput = new Map()
    const ineligible = {}
    for (const record of records) {
      const { job, source } = record
      const plan = await planPackageCleanup({ imports: paths.imports, protectedRoots: [...protectedRoots, ...sharedRoots], job, source, signal })
      if (!plan) continue
      if (!plan.files.length) {
        ineligible[plan.eligibility] = (ineligible[plan.eligibility] ?? 0) + 1
        continue
      }
      importsByOutput.set(plan.output, record)
      for (const file of plan.files) groups[plan.engine].set(pathKey(file.original.path), file)
    }
    const result = { status: 'empty', moved: 0, skipped: 0, bytes: 0, ineligible, operations: [] }
    for (const [engine, group] of Object.entries(groups)) {
      if (!group.size) continue
      const files = [...group.values()]
      const moved = await runCleanupOperation(db, { engine, files }, {
        async confirm() {
          const answer = await confirmRemoval(window, { engine, files,
            bytes: files.reduce((sum, file) => sum + file.original.info.size, 0) }, language)
          return answer.response === 1
        },
        recheck: beforeTrash && (async files => {
          const rejected = new Set()
          for (const output of new Set(files.map(file => file.output))) {
            if (!await beforeTrash(importsByOutput.get(output))) rejected.add(output)
          }
          return files.filter(file => !rejected.has(file.output))
        }),
        trash: path => shell.trashItem(path), signal,
      })
      result.moved += moved.moved
      result.skipped += moved.skipped
      result.bytes += moved.bytes
      if (moved.interrupted) result.interrupted = true
      result.operations.push(moved.operationId)
      if (moved.status === 'cancelled') {
        if (result.status === 'empty') result.status = 'cancelled'
      } else if (result.moved && (result.skipped || moved.status !== 'completed')) result.status = 'partially-completed'
      else if (result.status !== 'partially-completed') result.status = moved.status
    }
    return result
  }

  async function locked(action) {
    busy = true
    try {
      return await action()
    } catch (error) {
      console.error('Package source cleanup:', error.message)
      return { status: 'failed' }
    } finally {
      busy = false
    }
  }

}
