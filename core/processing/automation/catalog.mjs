import { randomUUID } from 'node:crypto'
import { transaction } from '../../index/index-schema.mjs'
import { IndexConflictError } from '../../index/index-errors.mjs'
import { inside } from '../../files/asset-files.mjs'
import { automationSettings, defaultAutomation, nextAutomationAt, storedAutomation } from './rule.mjs'
import { AutomationRun } from './run.mjs'
import { automationPreset } from './preset.mjs'
import { automationError } from './errors.mjs'
import { DefoldActionState } from './defold-state.mjs'
import { workflowUnityEditorVersion } from './unity-editor.mjs'
import { verifyDefoldProfile } from './defold-profile.mjs'

const identifier = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/
const checkId = id => {
  if (typeof id !== 'string' || !identifier.test(id)) throw automationError('invalid-id', 'Некорректный идентификатор.')
}
const iso = time => time === null ? null : new Date(time).toISOString()
const ruleSettings = settings => {
  const { defoldTarget, defoldProfile, unityEditorVersion, ...draft } = settings
  return { settings: draft, ...(defoldTarget && { defoldDestination: defoldTarget.path }),
    ...(defoldProfile && { defoldProfile }),
    ...(unityEditorVersion && { unityEditorVersion }) }
}
const shape = row => {
  if (!row) return undefined
  const report = row.report && JSON.parse(row.report)
  return {
    id: row.id, libraryId: row.library_id, trigger: row.trigger, phase: row.phase,
    startedAt: iso(row.created_at), finishedAt: iso(row.finished_at), ...ruleSettings(storedAutomation(row.settings)),
    scanJobId: row.scan_job_id, report: report && !report.defoldAction ? report : null, error: row.error,
    ...(row.finished_at === null && row.phase === 'report' && report?.defoldAction && { defoldPending: true }),
  }
}

export class AutomationCatalog {
  #db
  #index

  constructor(db, index) {
    this.#db = db
    this.#index = index
    this.defold = new DefoldActionState(db)
  }

  #library(id) {
    checkId(id)
    const value = this.#db.prepare('SELECT id, root, output_root_id FROM libraries WHERE id = ? AND enabled = 1').get(id)
    if (!value) throw automationError('library-disconnected', 'Библиотека не подключена.')
    return value
  }

  #rule(id) {
    return this.#db.prepare('SELECT * FROM automation_rules WHERE library_id = ?').get(id)
  }

  #active(id) {
    return this.#db.prepare('SELECT * FROM automation_runs WHERE library_id = ? AND finished_at IS NULL').get(id)
  }

  get(id) {
    checkId(id)
    return shape(this.#db.prepare('SELECT * FROM automation_runs WHERE id = ?').get(id))
  }

  status(id) {
    this.#library(id)
    const rule = this.#rule(id)
    const runs = this.#db.prepare(`SELECT * FROM automation_runs WHERE library_id = ?
      ORDER BY (finished_at IS NULL) DESC, rowid DESC LIMIT 12`).all(id).map(shape)
    return { libraryId: id, enabled: Boolean(rule?.enabled), revision: rule?.revision ?? 0,
      ...ruleSettings(rule ? storedAutomation(rule.settings) : defaultAutomation), nextAt: iso(rule?.next_at ?? null), runs }
  }

  save(id, input, ignoredPaths = [], time = Date.now(), defoldTarget, defoldProfile) {
    const library = this.#library(id)
    if (!input || typeof input.enabled !== 'boolean' || !Number.isSafeInteger(input.revision) || input.revision < 0) {
      throw automationError('state-required', 'Укажите состояние и версию сценария.')
    }
    if (Object.hasOwn(input, 'settings') && Object.hasOwn(input, 'preset')) {
      throw automationError('settings-or-preset', 'Укажите настройки или шаблон сценария.')
    }
    const settings = Object.hasOwn(input, 'preset') ? automationPreset(input.preset).settings : automationSettings(input.settings)
    const editor = input.unityEditorVersion === undefined ? undefined : workflowUnityEditorVersion(input.unityEditorVersion)
    if (settings.imports && settings.formats.length && (library.output_root_id ||
        [...ignoredPaths, ...this.#index.packageStorage.paths()].some(path => inside(path, library.root)))) {
      throw automationError('import-source-required', 'Для автоимпорта выберите папку исходных пакетов.')
    }
    return transaction(this.#db, () => {
      this.#library(id)
      const previous = this.#rule(id)
      if ((previous?.revision ?? 0) !== input.revision) {
        throw automationError('stale-revision', 'Настройки сценария уже изменились.', IndexConflictError)
      }
      const stored = previous && storedAutomation(previous.settings)
      const target = defoldTarget === undefined ? stored?.defoldTarget : defoldTarget
      if (defoldProfile && !target) throw automationError('defold-profile-destination', 'Укажите папку автоэкспорта Defold.')
      verifyDefoldProfile(this.#index.projects, defoldProfile)
      const profile = target && (defoldProfile === undefined ? stored?.defoldProfile : defoldProfile)
      const selectedEditor = editor ?? stored?.unityEditorVersion
      const snapshot = { ...settings, ...(target && { defoldTarget: target }),
        ...(profile && { defoldProfile: profile }),
        ...(selectedEditor && { unityEditorVersion: selectedEditor }) }
      this.#db.prepare(`INSERT INTO automation_rules (library_id, enabled, settings, next_at)
        VALUES (?, ?, ?, ?) ON CONFLICT(library_id) DO UPDATE SET enabled = excluded.enabled,
           settings = excluded.settings, revision = revision + 1, pending_scan_id = NULL, next_at = excluded.next_at`)
        .run(id, Number(input.enabled), JSON.stringify(snapshot), input.enabled ? nextAutomationAt(settings, time) : null)
      if (input.enabled && !previous?.enabled && !this.#active(id)) this.#begin(id, 'initial', time)
      return this.status(id)
    })
  }

  #begin(id, trigger, time, scanJobId = null) {
    const settings = this.#rule(id).settings
    const uuid = randomUUID()
    this.#db.prepare(`INSERT INTO automation_runs (id, library_id, trigger, phase, settings, created_at, touched_at, scan_job_id)
      VALUES (?, ?, ?, 'scan', ?, ?, ?, ?)`).run(uuid, id, trigger, settings, time, time, scanJobId)
    if (scanJobId) this.#db.prepare('INSERT INTO automation_run_jobs VALUES (?, ?)').run(uuid, scanJobId)
    this.#db.prepare('UPDATE automation_rules SET pending_scan_id = NULL WHERE library_id = ?').run(id)
    return this.get(uuid)
  }

  start(id, time = Date.now()) {
    return transaction(this.#db, () => {
      this.#library(id)
      if (!this.#rule(id)) throw automationError('rule-required', 'Сначала сохраните сценарий.')
      return shape(this.#active(id)) ?? this.#begin(id, 'manual', time)
    })
  }

  observeScan(job) {
    const { id, libraryId, result } = job
    if (!result.added && !result.changed && !result.moved && !result.missing && !result.packageSourcesChanged) return
    this.#db.prepare(`UPDATE automation_rules SET pending_scan_id = ? WHERE library_id = ?
      AND enabled = 1 AND json_extract(settings, '$.trigger') = 'change' AND NOT EXISTS (
        SELECT 1 FROM automation_runs WHERE library_id = ? AND finished_at IS NULL AND scan_job_id = ?
      )`).run(id, libraryId, libraryId, id)
  }

  detach(libraryId, time = Date.now()) {
    this.#db.prepare('UPDATE automation_rules SET enabled = 0, revision = revision + 1, next_at = NULL, pending_scan_id = NULL WHERE library_id = ?')
      .run(libraryId)
    this.#db.prepare("UPDATE automation_runs SET phase = 'cancelled', finished_at = ? WHERE library_id = ? AND finished_at IS NULL")
      .run(time, libraryId)
  }

  cancel(id, time = Date.now()) {
    checkId(id)
    const changes = this.#db.prepare("UPDATE automation_runs SET phase = 'cancelled', finished_at = ? WHERE id = ? AND finished_at IS NULL")
      .run(time, id).changes
    if (!changes) throw automationError('run-completed', 'Сценарий уже завершён.', IndexConflictError)
    return this.get(id)
  }

  jobs(id, limit = 30, offset = 0) {
    if (!this.get(id)) throw automationError('run-not-found', 'Запуск сценария не найден.')
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
      throw automationError('invalid-page', 'Некорректная страница заданий.')
    }
    const rows = this.#db.prepare(`SELECT j.id, j.type, j.status, j.attempts, j.progress, j.error,
      j.library_id AS libraryId, j.asset_id AS assetId, w.format, w.source_path AS source,
      j.export_formats AS exportFormats, NULLIF(w.editor_version, '') AS editorVersion, a.name AS assetName, l.name AS library
      FROM automation_run_jobs r JOIN processing_jobs j ON j.id = r.job_id
      LEFT JOIN package_watch_imports w ON w.job_id = j.id LEFT JOIN assets a ON a.id = j.asset_id
      LEFT JOIN libraries l ON l.id = j.library_id WHERE r.run_id = ?
      ORDER BY (j.status IN ('failed','interrupted')) DESC, j.rowid LIMIT ? OFFSET ?`).all(id, limit + 1, offset)
    return { jobs: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null }
  }

  retry(id, time = Date.now()) {
    checkId(id)
    return transaction(this.#db, () => {
      const run = this.get(id)
      if (!run || !['failed', 'partial'].includes(run.phase) || this.#active(run.libraryId)) {
        throw automationError('retry-unavailable', 'Этот запуск пока нельзя повторить.', IndexConflictError)
      }
      this.#library(run.libraryId)
      const candidates = this.#db.prepare(`SELECT j.id, j.type FROM automation_run_jobs r JOIN processing_jobs j ON j.id = r.job_id
        WHERE r.run_id = ? AND j.status IN ('failed','interrupted') AND j.attempts < 3
        ORDER BY j.id = ? DESC, j.type = 'package-import' DESC, j.rowid LIMIT 16`).all(id, run.scanJobId)
      const retried = []
      for (const job of candidates) {
        if (this.#index.jobs.retryAutomation(job.id)) retried.push(job)
      }
      const retryDefold = Boolean(run.report?.defold?.issues.length)
      if (!retried.length && !retryDefold) throw automationError('no-failed-jobs', 'Нет заданий, доступных для повтора.', IndexConflictError)
      const phase = retried.some(job => job.id === run.scanJobId) ? 'scan' :
        retried.some(job => job.type === 'package-import') ? 'import' : retried.length ? 'preview' : 'report'
      this.#db.prepare('UPDATE automation_run_targets SET report = NULL WHERE run_id = ?').run(id)
      this.#db.prepare(`UPDATE automation_runs SET phase = ?, finished_at = NULL, report = NULL, error = NULL, touched_at = ? WHERE id = ?`)
        .run(phase, time, id)
      return this.get(id)
    })
  }

  tick(ignoredPaths = [], time = Date.now(), runId = null) {
    const pending = this.#db.prepare(`SELECT 1 FROM automation_runs WHERE finished_at IS NULL AND (? IS NULL OR id = ?) UNION ALL
      SELECT 1 FROM automation_rules WHERE ? IS NULL AND enabled = 1 AND (next_at <= ? OR pending_scan_id IS NOT NULL) LIMIT 1`)
    if (!pending.get(runId, runId, runId, time)) return
    transaction(this.#db, () => {
      const due = runId === null && this.#db.prepare(`SELECT r.* FROM automation_rules r JOIN libraries l ON l.id = r.library_id
        WHERE r.enabled = 1 AND l.enabled = 1 AND (r.next_at <= ? OR r.pending_scan_id IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM automation_runs a WHERE a.library_id = r.library_id AND a.finished_at IS NULL)
        ORDER BY r.next_at, r.library_id LIMIT 1`).get(time)
      if (due) {
        const settings = JSON.parse(due.settings)
        this.#begin(due.library_id, settings.trigger, time, due.pending_scan_id)
        this.#db.prepare('UPDATE automation_rules SET next_at = ? WHERE library_id = ?')
          .run(nextAutomationAt(settings, time), due.library_id)
      }
      const run = this.#db.prepare(`SELECT r.* FROM automation_runs r JOIN libraries l ON l.id = r.library_id
        WHERE r.finished_at IS NULL AND l.enabled = 1 AND (? IS NULL OR r.id = ?) ORDER BY r.touched_at, r.rowid LIMIT 1`)
        .get(runId, runId)
      if (!run) return
      this.#db.prepare('UPDATE automation_runs SET touched_at = ? WHERE id = ?').run(time, run.id)
      new AutomationRun(this.#db, this.#index, run, time, ignoredPaths).advance()
    })
  }
}
