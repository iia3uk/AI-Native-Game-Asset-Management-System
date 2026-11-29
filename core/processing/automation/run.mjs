import { queueSimilarity } from '../../catalog/similarity/catalog.mjs'
import { storedAutomation } from './rule.mjs'

const scanning = ['pending', 'running']
const types = new Set(['scan', 'package-import', 'thumbnail'])

export class AutomationRun {
  constructor(db, index, run, time, ignoredPaths) {
    this.db = db
    this.index = index
    this.run = run
    this.time = time
    this.ignoredPaths = ignoredPaths
    this.settings = storedAutomation(run.settings)
  }

  get id() { return this.run.id }

  advance() {
    if (this.run.phase === 'scan') return this.scan()
    if (this.run.phase === 'import') return this.import()
    if (this.run.phase === 'preview') return this.preview()
    if (this.run.phase === 'report') return this.report()
  }

  phase(value) {
    this.db.prepare('UPDATE automation_runs SET phase = ? WHERE id = ?').run(value, this.id)
  }

  attach(id) {
    this.db.prepare('INSERT OR IGNORE INTO automation_run_jobs (run_id, job_id) VALUES (?, ?)').run(this.id, id)
  }

  target(libraryId, scanJobId) {
    this.db.prepare(`INSERT OR IGNORE INTO automation_run_targets (run_id, library_id, cursor, scan_job_id)
      VALUES (?, ?, ?, ?)`).run(this.id, libraryId, this.settings.previews ? 0 : null, scanJobId)
    if (scanJobId) this.attach(scanJobId)
  }

  clearCoveredChanges() {
    this.db.prepare('UPDATE automation_rules SET pending_scan_id = NULL WHERE library_id = ?').run(this.run.library_id)
  }

  scan() {
    if (!this.run.scan_job_id) {
      const job = this.index.jobs.automationScan(this.run.library_id)
      if (job) {
        this.clearCoveredChanges()
        this.db.prepare('UPDATE automation_runs SET scan_job_id = ? WHERE id = ?').run(job.id, this.id)
        this.attach(job.id)
      }
      return
    }
    const job = this.index.jobs.get(this.run.scan_job_id)
    if (scanning.includes(job.status)) return
    if (job.status === 'interrupted' && job.attempts < 3) {
      // Reconciliation may already own this library's scan slot. Keep the interrupted job linked until it can resume.
      if (this.index.jobs.retryAutomation(job.id)) this.clearCoveredChanges()
      return
    }
    if (job.status !== 'completed') return this.finish(job.status === 'cancelled' ? 'cancelled' : 'failed', null, job.error)
    this.target(this.run.library_id, job.id)
    this.phase(this.settings.imports && this.settings.formats.length ? 'import' : 'preview')
  }

  import() {
    const { library_id: libraryId, created_at: createdAt } = this.run
    const { formats, packageFolder, maxPackageMiB, exportFormats, unityEditorVersion } = this.settings
    if (!this.index.jobs.automationImports({ libraryId, formats, packageFolder, maxPackageMiB, exportFormats, unityEditorVersion },
      this.ignoredPaths, this.id, createdAt, id => this.attach(id))) return
    if (this.wait('package-import')) return
    // Import publication already records the output scan in the same transaction as the package result.
    this.db.prepare(`INSERT OR IGNORE INTO automation_run_targets (run_id, library_id, cursor, scan_job_id)
      SELECT r.run_id, j.library_id, ?, json_extract(j.result, '$.scanJobId')
      FROM automation_run_jobs r JOIN processing_jobs j ON j.id = r.job_id
      WHERE r.run_id = ? AND j.type = 'package-import' AND j.status = 'completed'
        AND j.library_id IS NOT NULL AND json_extract(j.result, '$.scanJobId') IS NOT NULL`)
      .run(this.settings.previews ? 0 : null, this.id)
    this.db.prepare(`INSERT OR IGNORE INTO automation_run_jobs (run_id, job_id)
      SELECT run_id, scan_job_id FROM automation_run_targets WHERE run_id = ? AND scan_job_id IS NOT NULL`).run(this.id)
    this.phase('preview')
  }

  preview() {
    if (this.wait('scan')) return
    const target = this.db.prepare(`SELECT t.library_id AS libraryId, t.cursor, l.enabled, j.status
      FROM automation_run_targets t JOIN libraries l ON l.id = t.library_id
      LEFT JOIN processing_jobs j ON j.id = t.scan_job_id
      WHERE t.run_id = ? AND t.cursor IS NOT NULL ORDER BY t.rowid LIMIT 1`).get(this.id)
    if (!target) {
      if (!this.wait('thumbnail')) this.phase('report')
      return
    }
    let next = null
    if (target.enabled && target.status === 'completed') {
      const { kind, assetFilter } = this.settings
      const page = queueSimilarity(this.index, { libraryId: target.libraryId, after: target.cursor, kind, assetFilter }, true)
      for (const id of [...page.jobIds, ...page.existingIds]) this.attach(id)
      next = page.nextCursor
    }
    this.db.prepare('UPDATE automation_run_targets SET cursor = ? WHERE run_id = ? AND library_id = ?')
      .run(next, this.id, target.libraryId)
  }

  wait(type) {
    if (!types.has(type)) throw new TypeError('Invalid automation job type.')
    const statuses = this.db.prepare(`SELECT j.id, j.status FROM automation_run_jobs r JOIN processing_jobs j ON j.id = r.job_id
      WHERE r.run_id = ? AND j.type = ? AND (j.status IN ('pending','running') OR (j.status = 'interrupted' AND j.attempts < 3))
      ORDER BY j.status = 'interrupted' DESC, j.rowid LIMIT 1`).get(this.id, type)
    if (!statuses) return false
    if (statuses.status !== 'interrupted') return true
    // A thumbnail or scan from a newer source may already occupy the same queue slot.
    if (this.index.jobs.retryAutomation(statuses.id)) return true
    return Boolean(this.db.prepare(`SELECT 1 FROM automation_run_jobs r JOIN processing_jobs j ON j.id = r.job_id
      WHERE r.run_id = ? AND j.type = ? AND j.status IN ('pending','running') LIMIT 1`).get(this.id, type))
  }

  report() {
    const target = this.db.prepare(`SELECT t.library_id AS libraryId, l.enabled, j.status
      FROM automation_run_targets t JOIN libraries l ON l.id = t.library_id
      LEFT JOIN processing_jobs j ON j.id = t.scan_job_id WHERE t.run_id = ? AND t.report IS NULL
      ORDER BY t.rowid LIMIT 1`).get(this.id)
    if (target) {
      const { libraryId, enabled, status } = target
      let report = { skipped: true }
      if (enabled && status === 'completed') {
        const { kind, assetFilter } = this.settings
        const coverage = this.index.similarity.coverage(libraryId, kind, assetFilter)
        const groups = this.settings.duplicates ? Object.fromEntries(['bytes', 'geometry', 'visual']
          .map(mode => [mode, this.index.similarity.groupCount(mode, libraryId, assetFilter)])) : {}
        report = { coverage, groups }
      }
      this.db.prepare('UPDATE automation_run_targets SET report = ? WHERE run_id = ? AND library_id = ?')
        .run(JSON.stringify(report), this.id, libraryId)
      return
    }
    let defold
    if (this.settings.defoldTarget && this.settings.imports && this.settings.formats.length) {
      defold = this.run.report && JSON.parse(this.run.report).defoldAction?.result
      if (!defold) {
        if (this.run.report === null) {
          this.db.prepare('UPDATE automation_runs SET report = ? WHERE id = ?')
            .run(JSON.stringify({ defoldAction: {} }), this.id)
        }
        return
      }
    }
    const jobs = this.db.prepare(`SELECT j.type, j.status, count(*) AS count FROM automation_run_jobs r
      JOIN processing_jobs j ON j.id = r.job_id WHERE r.run_id = ? GROUP BY j.type, j.status ORDER BY j.type, j.status`).all(this.id)
    const coverage = this.db.prepare(`SELECT count(*) AS libraries,
      COALESCE(sum(json_extract(report, '$.skipped')), 0) AS skipped,
      COALESCE(sum(json_extract(report, '$.coverage.total')), 0) AS eligible,
      COALESCE(sum(json_extract(report, '$.coverage.indexed')), 0) AS indexed,
      COALESCE(sum(json_extract(report, '$.groups.bytes')), 0) AS bytes,
      COALESCE(sum(json_extract(report, '$.groups.geometry')), 0) AS geometry,
      COALESCE(sum(json_extract(report, '$.groups.visual')), 0) AS visual
      FROM automation_run_targets WHERE run_id = ?`).get(this.id)
    const { libraries, skipped, eligible, indexed, ...duplicates } = coverage
    const failed = jobs.filter(job => job.status !== 'completed').reduce((count, job) => count + job.count, 0)
    const scan = this.index.jobs.get(this.run.scan_job_id)?.result
    this.finish(failed || skipped || defold?.issues.length ? 'partial' : 'complete', {
      scan, jobs, failed, libraries, skipped, previews: { eligible, indexed },
      ...(defold && { defold }),
      ...(this.settings.duplicates && { duplicates }),
    })
  }

  finish(phase, report = null, error = null) {
    this.db.prepare('UPDATE automation_runs SET phase = ?, finished_at = ?, report = ?, error = ? WHERE id = ?')
      .run(phase, this.time, report && JSON.stringify(report), error ?? null, this.id)
  }
}
