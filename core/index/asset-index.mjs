import { randomUUID } from 'node:crypto'
import { mkdir, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { checkedPath, discoverAssets, folderPath, identifyAsset, inside, pathKey } from '../files/asset-files.mjs'
import { hashFile } from '../files/hash.mjs'
import { analysisVersion, analyzeAsset, dependencyLimit, supportsAnalysis } from '../analysis/asset-analysis.mjs'
import { migrate, schemaVersion, transaction } from './index-schema.mjs'
import { IndexConflictError, IndexInputError } from './index-errors.mjs'
import { ProcessingJobs } from '../processing/processing-jobs.mjs'
import { QualityProfiles, validateQuality } from '../analysis/quality-profiles.mjs'
import { thumbnailPlan } from '../thumbnails/thumbnail-input.mjs'
import { maxPakInput } from '../packages/unreal/pak/limits.mjs'
import { watchedFormatByExtension, watchedPackageRecipe } from '../packages/watch-formats.mjs'
import { watchIoStoreSource } from '../packages/unreal/iostore/watch-source.mjs'
import { recordWatchedUnrealContent, watchUnrealContent } from '../packages/unreal/loose/watch-content.mjs'
import { watchUnityBinarySource } from '../packages/unity/bundle/watch-source.mjs'
import { FolderRuns } from '../packages/folder-processing/state.mjs'
import { PackageStorage } from '../packages/storage/registry.mjs'
import { sharedDirectoryAvailable } from '../packages/storage/shared.mjs'
import { smartQuery } from '../catalog/intelligence/query.mjs'
import { IntelligenceRecords } from './intelligence/records.mjs'
import { SemanticVectors } from './intelligence/vectors.mjs'
import { SimilarityRecords } from './intelligence/similarity.mjs'
import { AutomationCatalog } from '../processing/automation/catalog.mjs'
import { GameProjectCatalog } from '../catalog/projects/catalog.mjs'
import { PreviewReports } from './intelligence/preview-reports.mjs'
import { ApplicationSettings } from '../config/application-settings.mjs'
import { indexIntegrity } from './integrity.mjs'
import { catalogOverview } from './catalog-overview.mjs'
import { batchMetadata, metadataFields, stringField, validateMetadataChange } from './asset-metadata.mjs'

const readable = 'a.id, a.library_id AS libraryId, l.name AS library, a.path, a.name, a.ext, a.kind,' +
  ' a.size, a.mtime, a.hash, a.first_seen AS firstSeen, a.missing_since AS missingSince,' +
  ' a.category, a.tags, a.note, a.review, a.license'
const kinds = new Set(['model', 'image', 'other'])
const libraryIdPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/
const maxHashedSize = 1024 ** 3
const timestamp = () => new Date().toISOString()
const folded = value => value.normalize('NFKC').toLowerCase()
const content = (path, metadata = {}) =>
  folded([path, metadata.category, ...JSON.parse(metadata.tags ?? '[]'), metadata.note, metadata.license].join('\n'))
const indexedCatalog = 'FROM assets a JOIN libraries l ON a.library_id = l.id LEFT JOIN asset_intelligence i ON i.rowid = a.rowid'
const shape = asset => asset && { ...asset, tags: JSON.parse(asset.tags),
  ...(asset.classification && { classification: JSON.parse(asset.classification) }) }

export { IndexInputError } from './index-errors.mjs'

function countHashes(files) {
  const counts = new Map()
  for (const { hash } of files) if (hash) counts.set(hash, (counts.get(hash) ?? 0) + 1)
  return counts
}

function validateId(id) {
  if (typeof id !== 'string' || !libraryIdPattern.test(id)) throw new IndexInputError('Некорректный идентификатор.')
}

function allowedLibraries(condition, args, libraryIds) {
  if (libraryIds === undefined) return
  if (!Array.isArray(libraryIds) || libraryIds.length > 100) throw new IndexInputError('Некорректный список библиотек.')
  for (const id of libraryIds) validateId(id)
  condition.push(libraryIds.length ? 'a.library_id IN (' + libraryIds.map(() => '?').join(', ') + ')' : '0')
  args.push(...libraryIds)
}

export class AssetIndex {
  #db
  #intelligence
  #scans = new Map()

  static async open(path) {
    if (path !== ':memory:') await mkdir(dirname(path), { recursive: true })
    return new AssetIndex(path)
  }

  constructor(path, { readOnly = false } = {}) {
    this.#db = new DatabaseSync(path, { readOnly })
    try {
      this.#db.exec('PRAGMA busy_timeout=4000; PRAGMA foreign_keys=ON;')
      if (readOnly) {
        if (this.#db.prepare('PRAGMA user_version').get().user_version !== schemaVersion) {
          throw new Error('The asset index schema does not match this application.')
        }
      } else {
        this.#db.exec('PRAGMA journal_mode=WAL;')
        migrate(this.#db)
        this.#intelligence = new IntelligenceRecords(this.#db)
      }
      this.jobs = new ProcessingJobs(this.#db)
      this.folderRuns = new FolderRuns(this.#db)
      this.packageStorage = new PackageStorage(this.#db)
      this.qualityProfiles = new QualityProfiles(this.#db)
      this.vectors = new SemanticVectors(this.#db)
      this.similarity = new SimilarityRecords(this.#db)
      this.automations = new AutomationCatalog(this.#db, this)
      this.projects = new GameProjectCatalog(this.#db)
      this.previewReports = new PreviewReports(this.#db, this)
      this.settings = new ApplicationSettings(this.#db)
    } catch (error) {
      this.#db.close()
      throw error
    }
  }

  async close() {
    await Promise.allSettled(this.#scans.values())
    this.#db.close()
  }

  async connect(path) {
    const root = await folderPath(path).catch(() => { throw new IndexInputError('Папка не найдена или недоступна.', { code: 'index-folder-unavailable' }) })
    return this.registerLibrary(root, basename(root) || root)
  }

  // Used inside the package publication transaction, after committing its verified root to disk.
  registerLibrary(root, name, scope) {
    this.#db.prepare(`
      INSERT INTO libraries (id, root, root_key, name, created_at, output_root_id, output_dev, output_ino)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(root_key) DO UPDATE SET enabled = 1, generation = generation + 1,
        output_root_id = COALESCE(excluded.output_root_id, output_root_id),
        output_dev = COALESCE(excluded.output_dev, output_dev), output_ino = COALESCE(excluded.output_ino, output_ino)
      WHERE enabled = 0 OR (excluded.output_root_id IS NOT NULL AND
        (output_root_id IS NOT excluded.output_root_id OR output_dev IS NOT excluded.output_dev OR output_ino IS NOT excluded.output_ino))
    `).run(randomUUID(), root, pathKey(root), name, timestamp(), scope?.id ?? null, scope?.dev ?? null, scope?.ino ?? null)
    return this.#db.prepare('SELECT id, root, name FROM libraries WHERE root_key = ?').get(pathKey(root))
  }

  libraryStorage(id) {
    const row = this.#db.prepare('SELECT root, output_root_id, output_dev, output_ino FROM libraries WHERE id = ?').get(id)
    return row?.output_root_id && { storage: this.packageStorage.get(row.output_root_id),
      directory: { path: row.root, dev: row.output_dev, ino: row.output_ino } }
  }

  libraries() {
    return this.#db.prepare(`
      SELECT l.id, l.root, l.name, l.indexed_at AS indexedAt, l.watch_enabled AS watching,
        (SELECT json_group_array(w.format ORDER BY w.format) FROM package_watch_libraries w WHERE w.library_id = l.id) AS packageWatchFormats,
        EXISTS (SELECT 1 FROM automation_rules r WHERE r.library_id = l.id AND r.enabled = 1
          AND json_extract(r.settings, '$.trigger') = 'change') AS automationWatching,
        COUNT(a.id) AS assets,
        COUNT(CASE WHEN a.kind = 'model' THEN 1 END) AS models,
        COUNT(CASE WHEN a.kind = 'image' THEN 1 END) AS images,
        COALESCE(SUM(a.size), 0) AS bytes
      FROM libraries l LEFT JOIN assets a ON a.library_id = l.id AND a.missing_since IS NULL
      WHERE l.enabled = 1 GROUP BY l.id ORDER BY l.name, l.id
    `).all().map(library => {
      const packageWatchFormats = JSON.parse(library.packageWatchFormats)
      return { ...library, watching: Boolean(library.watching), automationWatching: Boolean(library.automationWatching),
        packageWatchFormats, packageWatching: packageWatchFormats.includes('unitypackage') }
    })
  }

  overview() {
    return catalogOverview(this.#db, this)
  }

  watchedLibraries() {
    return this.#db.prepare(`SELECT id, root, (
        SELECT json_group_array(format ORDER BY format) FROM package_watch_libraries WHERE library_id = libraries.id
    ) || COALESCE(':' || r.revision, '') AS formats, EXISTS (
      SELECT 1 FROM json_each(r.settings, '$.formats') WHERE value = 'unreal-content'
    ) AS watchUnrealContent FROM libraries
      LEFT JOIN automation_rules r ON r.library_id = libraries.id AND r.enabled = 1 AND json_extract(r.settings, '$.trigger') = 'change'
      WHERE libraries.enabled = 1 AND (watch_enabled = 1 OR r.library_id IS NOT NULL OR EXISTS (
        SELECT 1 FROM package_watch_libraries WHERE library_id = libraries.id
      ))`).all()
  }

  #automationWatching(id) {
    return this.#db.prepare(`SELECT 1 FROM automation_rules WHERE library_id = ? AND enabled = 1
      AND json_extract(settings, '$.trigger') = 'change'`).get(id)
  }

  setWatching(id, enabled) {
    validateId(id)
    if (typeof enabled !== 'boolean') throw new IndexInputError('Укажите, включено ли наблюдение.')
    return transaction(this.#db, () => {
      const library = this.#db.prepare('UPDATE libraries SET watch_enabled = ? WHERE id = ? AND enabled = 1 RETURNING id')
        .get(Number(enabled), id)
      if (!library) throw new IndexInputError('Библиотека не подключена.', { code: 'index-library-disconnected' })
      if (!enabled && !this.#automationWatching(id) &&
          !this.#db.prepare('SELECT 1 FROM package_watch_libraries WHERE library_id = ?').get(id)) this.jobs.cancelWatch(id)
      return { id, watching: enabled }
    })
  }

  setPackageWatching(id, enabled, ignoredPaths = [], format = 'unitypackage') {
    validateId(id)
    if (typeof enabled !== 'boolean') throw new IndexInputError('Укажите, включён ли автоимпорт.')
    if (typeof format !== 'string' || !watchedPackageRecipe(format)) throw new IndexInputError('Выберите формат автоимпорта.')
    return transaction(this.#db, () => {
      const library = this.#db.prepare('SELECT root, watch_enabled AS watching FROM libraries WHERE id = ? AND enabled = 1').get(id)
      if (!library) throw new IndexInputError('Библиотека не подключена.', { code: 'index-library-disconnected' })
      if (enabled) {
        if (ignoredPaths.some(path => inside(path, library.root))) throw new IndexInputError('Выберите папку с исходными пакетами вне каталогов результатов и кеша.')
        const { changes } = this.#db.prepare('INSERT OR IGNORE INTO package_watch_libraries (library_id, format) VALUES (?, ?)')
          .run(id, format)
        if (changes && format === 'unreal-iostore') {
          // A scan from before the opt-in did not check TOC companions.
          this.#db.prepare('UPDATE libraries SET generation = generation + 1 WHERE id = ?').run(id)
          this.#db.prepare(`DELETE FROM watched_package_sources WHERE asset_id IN (
            SELECT id FROM assets WHERE library_id = ? AND ext = 'utoc'
          )`).run(id)
        }
      } else {
        this.#db.prepare('DELETE FROM package_watch_libraries WHERE library_id = ? AND format = ?').run(id, format)
        this.jobs.cancelPackageWatch(id, format)
      }
      const packageWatchFormats = this.#db.prepare('SELECT format FROM package_watch_libraries WHERE library_id = ? ORDER BY format')
        .all(id).map(setting => setting.format)
      if (!library.watching && !packageWatchFormats.length && !this.#automationWatching(id)) this.jobs.cancelWatch(id)
      return { id, packageWatchFormats, packageWatching: packageWatchFormats.includes('unitypackage') }
    })
  }

  disconnect(id) {
    validateId(id)
    return transaction(this.#db, () => {
      const { changes } = this.#db.prepare(`
        UPDATE libraries SET enabled = 0, watch_enabled = 0, generation = generation + 1
        WHERE id = ? AND enabled = 1
      `).run(id)
      if (changes) {
        this.automations.detach(id)
        this.#db.prepare('DELETE FROM package_watch_libraries WHERE library_id = ?').run(id)
        this.jobs.cancelWatch(id)
        this.jobs.cancelPackageWatch(id)
        this.jobs.cancelThumbnails(id)
      }
      return Boolean(changes)
    })
  }

  async scan(id, { signal, onActivity, onProgress, beforeCommit, onCommit } = {}) {
    validateId(id)
    if (this.#scans.has(id)) return this.#scans.get(id)
    const pending = this.#scan(id, { signal, onActivity, onProgress, beforeCommit, onCommit })
    this.#scans.set(id, pending)
    try {
      return await pending
    } finally {
      this.#scans.delete(id)
    }
  }

  async #scan(id, { signal, onActivity, onProgress, beforeCommit, onCommit }) {
    const library = this.#db.prepare('SELECT * FROM libraries WHERE id = ? AND enabled = 1').get(id)
    if (!library) throw new IndexInputError('Библиотека не подключена.', { code: 'index-library-disconnected' })
    const scope = this.libraryStorage(id)
    const verifyScope = () => {
      if (scope && !sharedDirectoryAvailable(scope)) throw new IndexInputError('Общая папка библиотеки недоступна.')
    }
    verifyScope()
    const previous = this.#db.prepare(`
      SELECT a.*, p.processor_version, s.source_key AS watched_key, s.resources AS watched_resources
      FROM assets a LEFT JOIN asset_analysis p ON p.asset_id = a.id
      LEFT JOIN watched_package_sources s ON s.asset_id = a.id
      WHERE a.library_id = ?
    `).all(id)
    const byPath = new Map(previous.map(item => [item.path_key, item]))
    const discovered = new Map()
    const watchIoStore = this.#db.prepare(`SELECT 1 FROM package_watch_libraries WHERE library_id = ? AND format = 'unreal-iostore'
      UNION ALL SELECT 1 FROM automation_rules r, json_each(r.settings, '$.formats') f
        WHERE r.library_id = ? AND r.enabled = 1 AND f.value = 'unreal-iostore'
        AND COALESCE(json_extract(r.settings, '$.imports'), 1) = 1
      UNION ALL SELECT 1 FROM automation_runs r, json_each(r.settings, '$.formats') f
        WHERE r.library_id = ? AND r.finished_at IS NULL AND f.value = 'unreal-iostore'
        AND COALESCE(json_extract(r.settings, '$.imports'), 1) = 1 LIMIT 1`).get(id, id, id)
    const ioStoreFiles = new Map()
    const ioStoreTocs = []
    let hashed = 0
    let reused = 0
    let skippedHashes = 0
    for await (const file of discoverAssets(library.root, { strict: true, signal, onActivity })) {
      const key = pathKey(file.path)
      if (discovered.has(key)) throw new IndexInputError('В папке обнаружены имена, отличающиеся только регистром.')
      const existing = byPath.get(key)
      const { size, mtimeMs: mtime, ctimeMs: ctime } = file.info
      let hash = null
      let freshHash
      if (size > (file.ext === 'pak' ? maxPakInput : maxHashedSize)) {
        skippedHashes++
      } else if (existing?.hash && existing.size === size && existing.mtime === mtime && existing.ctime === ctime) {
        hash = existing.hash
        reused++
      } else {
        hash = await hashFile(library.root, file.absolute, file.info, signal, onActivity)
        freshHash = hash
        hashed++
      }
      const canReuse = existing?.processor_version === analysisVersion && existing.path === file.path &&
        (hash !== null ? existing.hash === hash : existing.size === size && existing.mtime === mtime && existing.ctime === ctime)
      const analysis = supportsAnalysis(file.ext) && !canReuse ? await analyzeAsset(library.root, file, signal) : null
      const watchedFormat = watchedFormatByExtension.get(file.ext)
      const packageSource = hash && (watchedFormat === 'unity-serialized' || watchedFormat === 'unityfs') ?
        await watchUnityBinarySource(library.root, file, hash, existing?.watched_resources, signal, watchedFormat === 'unity-serialized') : null
      discovered.set(key, { path: file.path, name: basename(file.path), ext: file.ext,
        kind: file.kind, size, mtime, ctime, hash, analysis, packageSource })
      if (watchIoStore && (file.ext === 'utoc' || file.ext === 'ucas')) {
        ioStoreFiles.set(key, { info: file.info, freshHash })
        if (file.ext === 'utoc') ioStoreTocs.push(file)
      }
      onProgress?.(discovered.size)
      onActivity?.()
    }
    for (const toc of ioStoreTocs) {
      const key = pathKey(toc.path)
      discovered.get(key).packageSource = await watchIoStoreSource(
        library.root, toc, ioStoreFiles, byPath.get(key)?.watched_resources, signal)
    }
    const unrealContent = await watchUnrealContent(this.#db, library, discovered, this.packageStorage.paths(), signal)
    signal?.throwIfAborted()
    const summary = { assets: discovered.size, added: 0, changed: 0, moved: 0, missing: 0, hashed, reused, skippedHashes }
    // A failed walk leaves the last successful scan intact. Never commit a stale scan from another process.
    return transaction(this.#db, () => {
      beforeCommit?.()
      signal?.throwIfAborted()
      verifyScope()
      const now = timestamp()
      const { changes } = this.#db.prepare(`
        UPDATE libraries SET indexed_at = ?, generation = generation + 1
        WHERE id = ? AND generation = ? AND enabled = 1
      `).run(now, id, library.generation)
      if (!changes) throw new IndexInputError('Состояние библиотеки изменилось. Повторите сканирование.')
      this.#recordScan(id, now, discovered, previous, byPath, summary)
      recordWatchedUnrealContent(this.#db, id, unrealContent, summary)
      onCommit?.(summary)
      return summary
    })
  }

  #recordScan(id, now, discovered, previous, byPath, summary) {
    const oldHashes = countHashes(previous.filter(item => !item.missing_since))
    const newHashes = countHashes(discovered.values())
    const unmatched = previous.filter(item => !item.missing_since && !discovered.has(item.path_key))
    const moves = new Map(unmatched.filter(item => oldHashes.get(item.hash) === 1 && newHashes.get(item.hash) === 1)
      .map(item => [item.hash, item]))
    const update = this.#db.prepare(`
      UPDATE assets SET path = ?, path_key = ?, name = ?, ext = ?, kind = ?, size = ?, mtime = ?, ctime = ?,
        hash = ?, missing_since = NULL, search_text = ? WHERE id = ?
    `)
    const insert = this.#db.prepare(`
      INSERT INTO assets(id, library_id, path, path_key, name, ext, kind, size, mtime, ctime, hash, first_seen, search_text)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const version = this.#db.prepare('INSERT INTO asset_versions(asset_id, path, size, mtime, hash, recorded_at) VALUES (?, ?, ?, ?, ?, ?)')
    const markMissing = this.#db.prepare('UPDATE assets SET missing_since = ? WHERE id = ?')
    const removePackageSource = this.#db.prepare('DELETE FROM watched_package_sources WHERE asset_id = ?')
    const savePackageSource = this.#db.prepare(`INSERT INTO watched_package_sources (asset_id, source_key, resources)
      VALUES (?, ?, ?) ON CONFLICT(asset_id) DO UPDATE SET source_key = excluded.source_key, resources = excluded.resources`)
    const fields = this.#db.prepare('SELECT category, tags, note, license FROM assets WHERE id = ?')
    const deleteAnalysis = this.#db.prepare('DELETE FROM asset_analysis WHERE asset_id = ?')
    const saveAnalysis = this.#db.prepare('INSERT INTO asset_analysis (asset_id, processor_version, report) VALUES (?, ?, ?)')
    const saveDependency = this.#db.prepare(`
      INSERT INTO asset_dependencies (asset_id, ordinal, role, location, path, path_key, dimensions) VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    for (const [key, file] of discovered) {
      const data = [file.path, key, file.name, file.ext, file.kind, file.size, file.mtime, file.ctime, file.hash]
      const present = byPath.get(key)
      const before = present ?? moves.get(file.hash)
      const assetId = before?.id ?? randomUUID()
      if (before) {
        const changed = before.size !== file.size || before.hash !== file.hash || before.mtime !== file.mtime || before.path !== file.path
        if (changed || before.missing_since || before.ctime !== file.ctime) {
          // A review can be edited while hashing runs. Read its latest search fields under the write lock.
          const metadata = fields.get(assetId)
          update.run(...data, content(file.path, metadata), assetId)
          if (changed || before.missing_since) version.run(assetId, file.path, file.size, file.mtime, file.hash, now)
          if (present) {
            summary.changed++
          } else {
            summary.moved++
            moves.delete(file.hash)
            before.moved = true
          }
        }
      } else {
        insert.run(assetId, id, ...data, now, content(file.path))
        version.run(assetId, file.path, file.size, file.mtime, file.hash, now)
        summary.added++
      }
      if (present && (file.packageSource?.key ?? null) !== present.watched_key) {
        summary.packageSourcesChanged = (summary.packageSourcesChanged ?? 0) + 1
      }
      if (file.packageSource && (file.packageSource.key !== before?.watched_key || file.packageSource.resources !== before?.watched_resources)) {
        savePackageSource.run(assetId, file.packageSource.key, file.packageSource.resources)
      } else if (!file.packageSource && before?.watched_key) {
        removePackageSource.run(assetId)
      }
      if (file.analysis || (before?.processor_version && !supportsAnalysis(file.ext))) deleteAnalysis.run(assetId)
      if (file.analysis) {
        const { dependencies, ...report } = file.analysis
        saveAnalysis.run(assetId, analysisVersion, JSON.stringify(report))
        for (const [order, item] of dependencies.entries()) {
          saveDependency.run(assetId, order, item.role, item.location, item.path, item.key,
            item.dimensions ? JSON.stringify(item.dimensions) : null)
        }
      }
      if (!before || before.path !== file.path || file.analysis) this.#intelligence.refresh(assetId)
    }
    for (const file of unmatched) if (!file.moved) {
      markMissing.run(now, file.id)
      summary.missing++
    }
  }

  search({ q = '', libraryId, libraryIds, kind, hash, mode = 'text', limit = 50, offset = 0 } = {}) {
    const query = stringField(q, 200)
    if (mode !== 'text' && mode !== 'smart') throw new IndexInputError('Неизвестный режим поиска.')
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
      throw new IndexInputError('Некорректная страница результатов.')
    }
    const condition = ['l.enabled = 1', 'a.missing_since IS NULL']
    const args = []
    allowedLibraries(condition, args, libraryIds)
    if (libraryId) {
      validateId(libraryId)
      condition.push('a.library_id = ?')
      args.push(libraryId)
    }
    if (kind) {
      if (!kinds.has(kind)) throw new IndexInputError('Неизвестный тип файла.')
      condition.push('a.kind = ?')
      args.push(kind)
    }
    if (hash) {
      if (typeof hash !== 'string' || !/^[\da-f]{64}$/.test(hash)) throw new IndexInputError('Некорректный SHA-256.')
      condition.push('a.hash = ?')
      args.push(hash)
    }
    let source = indexedCatalog
    let relevance = ''
    if (query && mode === 'smart') {
      const { match, triangles } = smartQuery(query)
      if (!match && triangles === null) return { assets: [], nextOffset: null }
      if (match) {
        source += ' JOIN asset_intelligence_search ON asset_intelligence_search.rowid = a.rowid'
        condition.push('asset_intelligence_search MATCH ?')
        args.push(match)
        relevance = 'bm25(asset_intelligence_search, 5, 1, 4, 3), '
      }
      if (triangles !== null) {
        condition.push('i.triangles BETWEEN 1 AND ?')
        args.push(triangles)
      }
    } else if (query) {
      const terms = folded(query).split(/\s+/)
      const indexed = terms.filter(term => [...term].length >= 3)
      if (indexed.length) {
        condition.push('a.rowid IN (SELECT rowid FROM asset_search WHERE asset_search MATCH ?)')
        args.push(indexed.map(term => '"' + term.replaceAll('"', '""') + '"').join(' AND '))
      }
      for (const term of terms.filter(term => [...term].length < 3)) {
        condition.push('instr(a.search_text, ?) > 0')
        args.push(term)
      }
    }
    const found = this.#db.prepare(`
      SELECT ${readable}, i.profile AS classification ${source}
      WHERE ${condition.join(' AND ')} ORDER BY ${relevance}a.name COLLATE NOCASE, a.id LIMIT ? OFFSET ?
    `).all(...args, limit + 1, offset)
    return { assets: found.slice(0, limit).map(shape), nextOffset: found.length > limit ? offset + limit : null }
  }

  asset(id) {
    validateId(id)
    return shape(this.#db.prepare(`
      SELECT ${readable}, l.root, l.generation, i.profile AS classification ${indexedCatalog}
      WHERE a.id = ? AND l.enabled = 1
    `).get(id))
  }

  assetPaths(libraryId, paths) {
    validateId(libraryId)
    if (!paths.length) return []
    return this.#db.prepare(`SELECT a.id, a.name, a.path, a.ext, a.kind, a.hash, a.size, a.mtime, a.ctime
      FROM assets a JOIN libraries l ON l.id = a.library_id AND l.enabled = 1
      WHERE a.library_id = ? AND a.missing_since IS NULL AND a.path_key IN (${paths.map(() => '?').join(',')})`)
      .all(libraryId, ...paths.map(pathKey))
  }

  thumbnailSource(id, libraryIds) {
    validateId(id)
    const asset = this.#db.prepare(`SELECT a.id, a.library_id AS libraryId, a.path, a.ext, a.size, a.hash,
      a.mtime, a.ctime, a.missing_since AS missingSince, l.root FROM assets a JOIN libraries l ON a.library_id = l.id
      WHERE a.id = ? AND l.enabled = 1`).get(id)
    if (!asset || (libraryIds !== undefined && !libraryIds.includes(asset.libraryId))) return null
    const scope = this.libraryStorage(asset.libraryId)
    if (scope && !sharedDirectoryAvailable(scope)) return null
    const dependencies = ['obj', 'png'].includes(asset.ext) ? [] : this.#db.prepare(`
      SELECT d.location, d.path AS reference, b.path, b.size, b.hash, b.mtime, b.ctime
      FROM asset_dependencies d LEFT JOIN assets b ON b.library_id = ? AND b.path_key = d.path_key AND b.missing_since IS NULL
      WHERE d.asset_id = ? AND d.role = 'buffer' AND d.location <> 'embedded' ORDER BY d.ordinal`).all(asset.libraryId, id)
    return thumbnailPlan(asset, dependencies)
  }

  inspect(id, { libraryIds, profileId } = {}) {
    const asset = this.asset(id)
    if (!asset || (libraryIds !== undefined && !libraryIds.includes(asset.libraryId))) return undefined
    const analysis = this.#analysis(asset)
    const details = { asset, versions: this.versions(id), analysis }
    if (profileId !== undefined) details.validation = validateQuality(asset, analysis, this.qualityProfiles.get(profileId))
    return details
  }

  projectQuality(asset, limits) {
    const analysis = Object.keys(limits).length ? this.#analysis(asset) : null
    return validateQuality(asset, analysis, { limits })
  }

  #analysis(asset) {
    const saved = this.#db.prepare('SELECT report FROM asset_analysis WHERE asset_id = ?').get(asset.id)
    if (!saved) return { status: supportsAnalysis(asset.ext) ? 'pending' : 'unsupported', metrics: {},
      issues: [], dependencies: [], dependenciesTruncated: false, dependenciesComplete: false }
    const report = JSON.parse(saved.report)
    const read = this.#db.prepare(`
      SELECT d.role, d.location, d.path, d.dimensions, b.id AS targetId, b.path AS targetPath, p.report
      FROM asset_dependencies d
      LEFT JOIN assets b ON b.library_id = ? AND b.path_key = d.path_key AND b.missing_since IS NULL
      LEFT JOIN asset_analysis p ON p.asset_id = b.id
      WHERE d.asset_id = ? ORDER BY d.ordinal
    `)
    const dependencies = []
    const materialLibraries = new Map()
    let completeMaterials = true
    function add(rows, via = null) {
      for (const { role, location, path, dimensions, targetId, targetPath, report: targetReport } of rows) {
        if (dependencies.length >= dependencyLimit) {
          report.dependenciesTruncated = true
          break
        }
        const target = targetReport ? JSON.parse(targetReport) : null
        dependencies.push({ role, path, via, targetId,
          status: location === 'local' ? (targetId ? 'available' : identifyAsset(path) ? 'unavailable' : 'unindexed') : location,
          dimensions: dimensions ? JSON.parse(dimensions) : target?.metrics.width && target?.metrics.height
            ? { width: target.metrics.width, height: target.metrics.height } : null })
        if (!via && role === 'material-library') {
          if (targetId) materialLibraries.set(targetId, targetPath)
          completeMaterials &&= target?.status === 'analyzed'
          if (target?.dependenciesTruncated) report.dependenciesTruncated = true
          if (target?.status === 'invalid' && !report.issues.includes('invalid-material-library')) {
            report.issues.push('invalid-material-library')
            if (report.status === 'analyzed') report.status = 'partial'
          }
        }
      }
    }
    add(read.all(asset.libraryId, asset.id))
    for (const [id, path] of materialLibraries) {
      if (dependencies.length >= dependencyLimit) {
        report.dependenciesTruncated = true
        break
      }
      add(read.all(asset.libraryId, id), path)
    }
    if (asset.ext === 'obj' && report.status !== 'invalid' && report.status !== 'limited') {
      const images = dependencies.filter(item => item.role === 'image')
      report.metrics.textures = completeMaterials && !report.dependenciesTruncated && images.every(item => item.path)
        ? new Set(images.map(item => pathKey(item.path))).size : null
    }
    const dependenciesComplete = ['analyzed', 'partial'].includes(report.status) && completeMaterials &&
      !report.dependenciesTruncated && !report.issues.includes('unreadable-texture-reference')
    return { ...report, dependencies, dependenciesComplete }
  }

  updateAsset(id, change) {
    validateId(id)
    validateMetadataChange(change)
    return transaction(this.#db, () => {
      const before = this.asset(id)
      if (!before) throw new IndexInputError('Ассет отсутствует.', { code: 'index-asset-missing' })
      this.#writeMetadata(before, metadataFields({ ...before, ...change }), this.#metadataWriter())
      return this.asset(id)
    })
  }

  updateAssets(input) {
    const { ids, apply } = batchMetadata(input)
    for (const id of ids) validateId(id)
    return transaction(this.#db, () => {
      const files = ids.map(id => this.asset(id))
      if (files.some(file => !file || file.missingSince)) {
        throw new IndexConflictError('Один из выбранных файлов недоступен. Обновите выбор.',
          { code: 'index-asset-unavailable' })
      }
      const writer = this.#metadataWriter()
      let changed = 0
      for (const before of files) {
        const record = metadataFields({ ...before, ...apply(before) })
        if (record.category === before.category && record.review === before.review && record.tags === JSON.stringify(before.tags)) continue
        this.#writeMetadata(before, record, writer)
        changed++
      }
      return { changed }
    })
  }

  #metadataWriter() {
    return this.#db.prepare('UPDATE assets SET category = ?, tags = ?, note = ?, review = ?, license = ?, search_text = ? WHERE id = ?')
  }

  #writeMetadata(before, record, statement) {
    statement.run(record.category, record.tags, record.note, record.review, record.license, content(before.path, record), before.id)
    this.#intelligence.refresh(before.id)
  }

  versions(id) {
    if (!this.asset(id)) return []
    return this.#db.prepare(`
      SELECT path, size, mtime, hash, recorded_at AS recordedAt FROM asset_versions
      WHERE asset_id = ? ORDER BY version DESC LIMIT 100
    `).all(id)
  }

  duplicates(limit = 50, offset = 0, libraryIds) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
      throw new IndexInputError('Некорректная страница результатов.')
    }
    const condition = ['l.enabled = 1', 'a.missing_since IS NULL', 'a.hash IS NOT NULL']
    const args = []
    allowedLibraries(condition, args, libraryIds)
    return this.#db.prepare(`
      SELECT a.hash, COUNT(*) AS count, MAX(a.size) AS size FROM assets a JOIN libraries l ON a.library_id = l.id
      WHERE ${condition.join(' AND ')}
      GROUP BY a.hash HAVING COUNT(*) > 1 ORDER BY count DESC, a.hash LIMIT ? OFFSET ?
    `).all(...args, limit, offset)
  }

  exportMetadata(libraryId) {
    const condition = ['l.enabled = 1', 'a.missing_since IS NULL']
    const args = []
    if (libraryId) allowedLibraries(condition, args, [libraryId])
    const rows = this.#db.prepare(`
      SELECT ${readable} FROM assets a JOIN libraries l ON a.library_id = l.id
      WHERE ${condition.join(' AND ')} ORDER BY a.name COLLATE NOCASE, a.id
    `)
    return { version: 1, assets: [...rows.iterate(...args)].map(shape) }
  }

  integrity() {
    return { ...indexIntegrity(this.#db), schemaVersion }
  }

  async backup(directory) {
    await mkdir(directory, { recursive: true })
    const destination = join(directory, 'index-' + randomUUID() + '.sqlite')
    const partial = destination + '.partial'
    try {
      await backup(this.#db, partial)
      await rename(partial, destination)
      return destination
    } finally {
      await rm(partial, { force: true })
    }
  }
}
