import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'
import { transaction } from '../index/index-schema.mjs'
import { IndexInputError } from '../index/index-errors.mjs'
import { adoptWatchedImports, hasWatchedImportCandidate, queueWatchedPackages } from './package-watch.mjs'

const fields = 'id, library_id AS libraryId, type, status, priority, created_at AS createdAt, started_at AS startedAt,' +
  ' finished_at AS finishedAt, attempts, progress, result, error, trigger, cancel_requested AS cancelRequested,' +
  ' asset_id AS assetId, source_key AS sourceKey, package_path AS packagePath, export_formats AS exportFormats,' +
  ' engine_mode AS engineMode, editor_version AS editorVersion, pause_requested AS pauseRequested, output_root_id AS outputRootId,' +
  " CASE WHEN type = 'scan' THEN EXISTS (SELECT 1 FROM automation_run_jobs WHERE job_id = processing_jobs.id) END AS automation"
const leaseMs = 15_000
const importLimit = 16
const now = () => new Date().toISOString()
const parking = 'pause_requested = 1 AND cancel_requested = 0'
const queueStates = new Map([
  ['active', "status = 'running' OR (status = 'pending' AND pause_requested = 0)"],
  ['paused', "status = 'pending' AND " + parking],
  ['failed', "status IN ('failed', 'interrupted')"],
  ['finished', "status IN ('completed', 'cancelled')"],
])
const jobIdPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/
const queueFields = `id, library_id AS libraryId, type, status, created_at AS createdAt, attempts, progress, trigger,
  substr(error, 1, 500) AS error, pause_requested AS pauseRequested, cancel_requested AS cancelRequested, package_path AS packagePath,
  asset_id AS assetId, (SELECT name FROM assets WHERE id = processing_jobs.asset_id) AS assetName,
  (SELECT name FROM libraries WHERE id = processing_jobs.library_id) AS libraryName`
const releasingLease = `
  status = CASE WHEN ${parking} THEN 'pending' WHEN cancel_requested = 1 THEN 'cancelled' ELSE ? END,
  progress = CASE WHEN ${parking} THEN 0 ELSE COALESCE(?, progress) END,
  attempts = attempts - (${parking}),
  result = CASE WHEN pause_requested = 1 OR cancel_requested = 1 THEN NULL ELSE ? END,
  error = CASE WHEN pause_requested = 1 OR cancel_requested = 1 THEN NULL ELSE ? END,
  started_at = CASE WHEN ${parking} THEN NULL ELSE started_at END,
  finished_at = CASE WHEN ${parking} THEN NULL ELSE ? END,
  worker = NULL, lease_until = NULL`

function shape(job) {
  if (!job) return job
  const { packagePath, exportFormats, engineMode, editorVersion, pauseRequested, outputRootId, automation, ...fields } = job
  if (automation) fields.automation = true
  if (packagePath) {
    fields.packageName = basename(packagePath)
    if (exportFormats) fields.exportFormats = exportFormats.split(',')
    if (engineMode !== 'engineless') fields.engineMode = engineMode
    if (editorVersion) fields.editorVersion = editorVersion
    if (outputRootId) fields.outputRootId = outputRootId
    if (pauseRequested) {
      fields.pauseRequested = true
      if (fields.status === 'pending') fields.status = 'paused'
    }
  }
  return { ...fields, result: job.result && JSON.parse(job.result), cancelRequested: Boolean(job.cancelRequested) }
}

export class ProcessingJobs {
  #db

  constructor(db) {
    this.#db = db
  }

  get(id) {
    return shape(this.#db.prepare('SELECT ' + fields + ' FROM processing_jobs WHERE id = ?').get(id))
  }

  completedImport(libraryId) {
    return shape(this.#db.prepare(`SELECT ${fields} FROM processing_jobs
      WHERE library_id = ? AND type = 'package-import' AND status = 'completed'
      ORDER BY rowid DESC LIMIT 1`).get(libraryId))
  }

  list({ libraryId, type, limit = 50, offset = 0 } = {}) {
    const conditions = []
    const args = []
    if (libraryId) {
      conditions.push('library_id = ?')
      args.push(libraryId)
    }
    if (type) {
      conditions.push('type = ?')
      args.push(type)
    }
    const filter = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''
    return this.#db.prepare(`SELECT ${fields} FROM processing_jobs ${filter}
      ORDER BY (status IN ('pending','running')) DESC, pause_requested ASC, created_at DESC, rowid DESC LIMIT ? OFFSET ?`)
      .all(...args, limit, offset).map(shape)
  }

  queueCounts() {
    const fields = [...queueStates].map(([name, predicate]) => 'count(CASE WHEN ' + predicate + ' THEN 1 END) AS ' + name)
    return this.#db.prepare('SELECT ' + fields.join(', ') + ' FROM processing_jobs').get()
  }

  queuePage({ type, state, jobId, limit, offset }) {
    const stateFilter = state ? queueStates.get(state) : null
    if ((state && !stateFilter) || (type && !['scan', 'thumbnail', 'package-import'].includes(type)) ||
        (jobId && (typeof jobId !== 'string' || !jobIdPattern.test(jobId))) ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 50 ||
        !Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) {
      throw new IndexInputError('Недопустимые параметры очереди.')
    }
    const conditions = [type && 'type = ?', jobId && 'id = ?', stateFilter && '(' + stateFilter + ')'].filter(Boolean)
    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''
    const rows = this.#db.prepare(`SELECT ${queueFields} FROM processing_jobs ${where}
      ORDER BY (status = 'running' OR (status = 'pending' AND pause_requested = 0)) DESC,
      created_at DESC, rowid DESC LIMIT ? OFFSET ?`).all(...[type, jobId].filter(Boolean), limit + 1, offset)
    return { jobs: rows.slice(0, limit).map(shape), nextOffset: rows.length > limit ? offset + limit : null }
  }

  enqueue(libraryId, { priority = 0, trigger = 'manual' } = {}) {
    return transaction(this.#db, () => this.#enqueueScan(libraryId, priority, trigger))
  }

  #enqueueScan(libraryId, priority, trigger) {
    const library = this.#db.prepare(`SELECT watch_enabled OR EXISTS (
      SELECT 1 FROM package_watch_libraries WHERE library_id = libraries.id
    ) OR EXISTS (SELECT 1 FROM automation_rules WHERE library_id = libraries.id AND enabled = 1
      AND json_extract(settings, '$.trigger') = 'change') AS watching
      FROM libraries WHERE id = ? AND enabled = 1`).get(libraryId)
    if (!library || (trigger === 'watch' && !library.watching)) return null
    const current = this.#db.prepare(`SELECT id, trigger, cancel_requested FROM processing_jobs WHERE library_id = ? AND type = 'scan'
      AND status IN ('pending','running')`).get(libraryId)
    if (current) {
      if (trigger === 'manual' && current.trigger === 'watch' && !current.cancel_requested) {
        this.#db.prepare("UPDATE processing_jobs SET trigger = 'manual', priority = MAX(priority, ?) WHERE id = ?")
          .run(priority, current.id)
      }
      return this.get(current.id)
    }
    const id = randomUUID()
    this.#db.prepare(`INSERT INTO processing_jobs (id, library_id, type, status, priority, created_at, trigger)
      VALUES (?, ?, 'scan', 'pending', ?, ?, ?)`).run(id, libraryId, priority, now(), trigger)
    return this.get(id)
  }

  #activeImport(path, key, exportFormats, mode, editorVersion, outputRootId = null) {
    return this.#db.prepare(`SELECT id FROM processing_jobs WHERE type = 'package-import' AND package_path = ?
      AND source_key = ? AND export_formats = ? AND engine_mode = ? AND editor_version = ?
      AND output_root_id IS ? AND status IN ('pending','running')`).get(path, key, exportFormats, mode, editorVersion, outputRootId)
  }

  #importCount() {
    return this.#db.prepare(`SELECT COUNT(*) AS count FROM processing_jobs
      WHERE type = 'package-import' AND status IN ('pending','running')`).get().count
  }

  #createImport(path, key, formats, mode, editorVersion, priority, trigger, outputRootId = null) {
    const id = randomUUID()
    this.#db.prepare(`INSERT INTO processing_jobs (id, type, status, priority, created_at, source_key, package_path,
      export_formats, engine_mode, editor_version, trigger, output_root_id)
      VALUES (?, 'package-import', 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, priority, now(), key, path, formats, mode, editorVersion, trigger, outputRootId)
    return this.get(id)
  }

  enqueueImport(path, key, exportFormats = '', { mode = 'engineless', editorVersion = '', outputRootId = null } = {},
    onQueued = job => job) {
    return transaction(this.#db, () => {
      const current = this.#activeImport(path, key, exportFormats, mode, editorVersion, outputRootId)
      if (current) {
        this.#db.prepare("UPDATE processing_jobs SET trigger = 'manual', priority = MAX(priority, 0) WHERE id = ? AND cancel_requested = 0")
          .run(current.id)
        return onQueued(this.get(current.id))
      }
      if (this.#importCount() >= importLimit) throw new IndexInputError('Очередь импорта заполнена.')
      return onQueued(this.#createImport(path, key, exportFormats, mode, editorVersion, 0, 'manual', outputRootId))
    })
  }

  refillWatchedImports(ignoredPaths) {
    const mode = 'engineless'
    const excluded = [...ignoredPaths, ...this.#db.prepare('SELECT root FROM package_output_roots').all().map(row => row.root)]
    return transaction(this.#db, () => queueWatchedPackages(this.#db, importLimit - 1 - this.#importCount(), excluded, (path, key, formats) => {
      if (this.#activeImport(path, key, formats, mode, '')) return null
      return this.#createImport(path, key, formats, mode, '', -10, 'watch')
    }))
  }

  // Automation owns the surrounding transaction so the job and its run link commit together.
  automationScan(libraryId) {
    const running = this.#db.prepare(`SELECT 1 FROM processing_jobs WHERE library_id = ? AND type = 'scan'
      AND status IN ('pending','running') AND (status = 'running' OR cancel_requested = 1)`).get(libraryId)
    return running ? null : this.#enqueueScan(libraryId, -10, 'manual')
  }

  automationImports(scope, ignoredPaths, runId, startedAt, attach) {
    const slots = Math.min(8, importLimit - 1 - this.#importCount())
    const excluded = [...ignoredPaths, ...this.#db.prepare('SELECT root FROM package_output_roots').all().map(row => row.root)]
    adoptWatchedImports(this.#db, scope, excluded, runId, startedAt)
    if (slots <= 0) return !hasWatchedImportCandidate(this.#db, scope, excluded)
    let waiting = false
    const queued = queueWatchedPackages(this.#db, slots, excluded, (path, key, formats, editorVersion) => {
      const mode = editorVersion ? 'engine-assisted' : 'engineless'
      if (this.#activeImport(path, key, formats, mode, editorVersion)) {
        waiting = true
        return null
      }
      const job = this.#createImport(path, key, formats, mode, editorVersion, -10, 'watch')
      attach(job.id)
      return job
    }, scope)
    return !waiting && queued < slots
  }

  latestThumbnail(assetId, sourceKey) {
    return shape(this.#db.prepare(`SELECT ${fields} FROM processing_jobs
      WHERE type = 'thumbnail' AND asset_id = ? AND source_key = ? ORDER BY rowid DESC LIMIT 1`).get(assetId, sourceKey))
  }

  enqueueThumbnail({ id: assetId, libraryId, key }) {
    return transaction(this.#db, () => this.#enqueueThumbnail(assetId, libraryId, key))
  }

  #enqueueThumbnail(assetId, libraryId, key) {
      const asset = this.#db.prepare(`SELECT 1 FROM assets a JOIN libraries l ON a.library_id = l.id
        WHERE a.id = ? AND l.id = ? AND l.enabled = 1 AND a.missing_since IS NULL`).get(assetId, libraryId)
      if (!asset) return null
      const current = this.#db.prepare(`SELECT id FROM processing_jobs WHERE type = 'thumbnail' AND asset_id = ?
        AND source_key = ? AND status IN ('pending','running')`).get(assetId, key)
      if (current) return this.get(current.id)
      const id = randomUUID()
      this.#db.prepare(`INSERT INTO processing_jobs (id, library_id, type, status, priority, created_at, asset_id, source_key)
        VALUES (?, ?, 'thumbnail', 'pending', 0, ?, ?, ?)`).run(id, libraryId, now(), assetId, key)
      return this.get(id)
  }

  activeThumbnails(libraryId) {
    return this.#db.prepare(`SELECT count(*) AS active FROM processing_jobs
      WHERE type = 'thumbnail' AND status IN ('pending','running') AND (? IS NULL OR library_id = ?)`)
      .get(libraryId ?? null, libraryId ?? null).active
  }

  enqueueThumbnailBatch(plans, { withinTransaction = false, adopt = false } = {}) {
    const write = () => {
      let capacity = Math.max(0, 128 - this.activeThumbnails())
      const jobIds = []
      const existingIds = []
      let examined = 0
      for (const { id, libraryId, key, status } of plans) {
        const previous = status === 'ready' && this.latestThumbnail(id, key)
        if (adopt && previous && previous.status !== 'completed') existingIds.push(previous.id)
        if (status === 'ready' && (!previous || previous.status === 'completed')) {
          if (!capacity) break
          const job = this.#enqueueThumbnail(id, libraryId, key)
          if (job) {
            capacity--
            jobIds.push(job.id)
          }
        }
        examined++
      }
      return { examined, jobIds, ...(adopt && { existingIds }) }
    }
    return withinTransaction ? write() : transaction(this.#db, write)
  }

  cancelWatch(libraryId) {
    this.#cancelWhere("library_id = ? AND trigger = 'watch'", libraryId)
  }

  cancelPackageWatch(libraryId, format = null) {
    this.#cancelWhere(`trigger = 'watch' AND id IN (SELECT job_id FROM package_watch_imports
      WHERE library_id = ? AND (? IS NULL OR format = ?))`, libraryId, format, format)
  }

  cancelThumbnails(libraryId) {
    this.#cancelWhere("library_id = ? AND type = 'thumbnail'", libraryId)
  }

  cancel(id) {
    this.#cancelWhere('id = ?', id)
    return this.get(id)
  }

  pauseImport(id) {
    const job = this.#db.prepare(`UPDATE processing_jobs SET pause_requested = 1
      WHERE id = ? AND type = 'package-import' AND status IN ('pending','running') AND cancel_requested = 0
      RETURNING ${fields}`).get(id)
    return shape(job)
  }

  resumeImport(id) {
    const job = this.#db.prepare(`UPDATE processing_jobs SET pause_requested = 0
      WHERE id = ? AND type = 'package-import' AND status = 'pending' AND ${parking}
      RETURNING ${fields}`).get(id)
    return shape(job)
  }

  #cancelWhere(condition, ...args) {
    this.#db.prepare(`
      UPDATE processing_jobs SET cancel_requested = 1, pause_requested = 0,
        status = CASE WHEN status = 'pending' THEN 'cancelled' ELSE status END,
        finished_at = CASE WHEN status = 'pending' THEN ? ELSE finished_at END
      WHERE (${condition}) AND status IN ('pending','running')
    `).run(now(), ...args)
  }

  retry(id) {
    return transaction(this.#db, () => this.#retry(id))
  }

  // Reuse the same source fingerprint and preserve the automatic source checks.
  retryAutomation(id) {
    return this.#retry(id, true)
  }

  #retry(id, automatic = false) {
      const job = this.get(id)
      if (!job || !['failed', 'interrupted', 'cancelled'].includes(job.status) || job.attempts >= 3) return null
      if (job.type === 'package-import') {
        if (this.#activeImport(this.importSource(job.id), job.sourceKey, job.exportFormats?.join(',') ?? '',
          job.engineMode ?? 'engineless', job.editorVersion ?? '', job.outputRootId)) return null
        if (this.#importCount() >= importLimit) {
          if (automatic) return null
          throw new IndexInputError('Очередь импорта заполнена.')
        }
      } else {
        const library = this.#db.prepare('SELECT id FROM libraries WHERE id = ? AND enabled = 1').get(job.libraryId)
        const other = job.type === 'scan' ? this.#db.prepare(`SELECT id FROM processing_jobs
          WHERE type = 'scan' AND library_id = ? AND status IN ('pending','running')`).get(job.libraryId)
          : this.#db.prepare(`SELECT id FROM processing_jobs WHERE type = 'thumbnail' AND asset_id = ?
            AND source_key = ? AND status IN ('pending','running')`).get(job.assetId, job.sourceKey)
        if (!library || other) return null
      }
      this.#db.prepare(`UPDATE processing_jobs SET status = 'pending', progress = 0, started_at = NULL,
        finished_at = NULL, result = NULL, error = NULL, cancel_requested = 0, trigger = ?, priority = ?
        WHERE id = ?`).run(automatic ? job.trigger : 'manual', automatic ? job.priority : Math.max(job.priority, 0), id)
      return this.get(id)
  }

  claim(worker, type = 'scan', targetId = null, automationRunId = null) {
    const time = Date.now()
    const pending = this.#db.prepare(`SELECT 1 FROM processing_jobs
      WHERE type = ? AND ((status = 'pending' AND pause_requested = 0) OR
        (status = 'running' AND lease_until <= ?)) LIMIT 1`)
    if (!pending.get(type, time)) return null
    return transaction(this.#db, () => {
      this.#db.prepare(`UPDATE processing_jobs SET ${releasingLease}
        WHERE type = ? AND status = 'running' AND lease_until <= ?`)
        .run('interrupted', null, null, 'Worker stopped unexpectedly.', now(), type, time)
      if (type !== 'scan' && this.#db.prepare("SELECT 1 FROM processing_jobs WHERE type = ? AND status = 'running'").get(type)) return null
      const job = this.#db.prepare(`SELECT id FROM processing_jobs WHERE type = ? AND status = 'pending' AND pause_requested = 0
        AND (? IS NULL OR id = ?) AND (? IS NULL OR EXISTS (
          SELECT 1 FROM automation_run_jobs WHERE run_id = ? AND job_id = processing_jobs.id
        )) ORDER BY priority DESC, created_at, rowid LIMIT 1`).get(type, targetId, targetId, automationRunId, automationRunId)
      if (!job) return null
      this.#db.prepare(`UPDATE processing_jobs SET status = 'running', attempts = attempts + 1,
        started_at = ?, worker = ?, lease_until = ? WHERE id = ?`).run(now(), worker, time + leaseMs, job.id)
      return this.get(job.id)
    })
  }

  heartbeat(id, worker, progress) {
    return this.#db.prepare(`UPDATE processing_jobs SET progress = ?, lease_until = ?
      WHERE id = ? AND worker = ? AND status = 'running'
      RETURNING cancel_requested AS cancelled, pause_requested AS paused`)
      .get(progress, Date.now() + leaseMs, id, worker)
  }

  finish(id, worker, { status, progress, result = null, error = null }) {
    this.#db.prepare(`UPDATE processing_jobs SET ${releasingLease}
      WHERE id = ? AND worker = ? AND status = 'running'`)
      .run(status, progress, result && JSON.stringify(result), error, now(), id, worker)
    return this.get(id)
  }

  completeThumbnail(id, worker, publish = () => {}) {
    return transaction(this.#db, () => {
      const owner = this.#db.prepare(`SELECT 1 FROM processing_jobs WHERE id = ? AND worker = ? AND type = 'thumbnail'
        AND status = 'running' AND cancel_requested = 0 AND lease_until > ?`).get(id, worker, Date.now())
      if (!owner) throw new IndexInputError('Публикация миниатюры отменена.')
      publish()
      return this.finish(id, worker, { status: 'completed', progress: 100, result: { format: 'png' } })
    })
  }

  importSource(id) {
    return this.#db.prepare("SELECT package_path FROM processing_jobs WHERE id = ? AND type = 'package-import'").get(id)?.package_path
  }

  watchedImportSource(id) {
    return this.#db.prepare(`SELECT l.root, l.enabled, w.source_path AS path, w.format, w.editor_version AS editorVersion
      FROM package_watch_imports w JOIN libraries l ON l.id = w.library_id WHERE w.job_id = ?`).get(id)
  }

  completeImport(id, worker, publish) {
    return transaction(this.#db, () => {
      const owner = this.#db.prepare(`SELECT 1 FROM processing_jobs WHERE id = ? AND worker = ? AND type = 'package-import'
        AND status = 'running' AND cancel_requested = 0 AND pause_requested = 0 AND lease_until > ?`).get(id, worker, Date.now())
      if (!owner) throw new IndexInputError('Публикация пакета отменена.')
      const result = publish()
      let scanJobId = null
      if (result.library) {
        const { id: libraryId } = result.library
        scanJobId = this.#enqueueScan(libraryId, 0, 'manual').id
        this.#db.prepare('UPDATE processing_jobs SET library_id = ? WHERE id = ?').run(libraryId, id)
      }
      return this.finish(id, worker, { status: 'completed', progress: 100, result: { ...result, scanJobId } })
    })
  }
}
