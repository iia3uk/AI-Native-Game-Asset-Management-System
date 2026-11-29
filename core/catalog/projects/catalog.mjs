import { randomUUID } from 'node:crypto'
import { IndexConflictError, IndexInputError } from '../../index/index-errors.mjs'
import { transaction } from '../../index/index-schema.mjs'
import { filterLibraries, libraryScope, pageSize, projectId, projectIds, projectSettings, projectText } from './settings.mjs'

const timeNow = () => new Date().toISOString()
const collectionFields = 'c.id, c.project_id AS projectId, c.name, c.created_at AS createdAt'
const assetFields = `a.id, a.library_id AS libraryId, l.name AS library, a.name, a.path, a.ext, a.kind, a.size, a.hash,
  a.missing_since AS missingSince, l.enabled, i.profile AS classification`
const assetTables = 'assets a JOIN libraries l ON l.id = a.library_id LEFT JOIN asset_intelligence i ON i.rowid = a.rowid'
const visualSearchJoin = ` JOIN preview_intelligence p ON p.asset_id = a.id
  JOIN asset_similarity s ON s.asset_id = a.id AND s.source_key = p.source_key
    AND s.source_hash = a.hash AND s.image_sha256 = p.image_sha256
  JOIN preview_intelligence_search ON preview_intelligence_search.rowid = p.rowid`
const visualSearchFields = `, p.search_terms AS visualTerms, p.language AS visualLanguage,
  p.source_key AS visualKey, p.image_sha256 AS visualDigest, p.analyzed_at AS visualDate, p.model AS visualModel,
  p.provider_key AS visualProvider`
const shapeAsset = ({ classification, enabled, ...asset }) => ({
  ...asset, available: Boolean(enabled && !asset.missingSince), classification: classification ? JSON.parse(classification) : null,
})

export class GameProjectCatalog {
  #db
  #libraries

  constructor(db) {
    this.#db = db
    this.#libraries = db.prepare('SELECT library_id AS id FROM game_project_libraries WHERE project_id = ? ORDER BY library_id')
  }

  #shape(row, permitted) {
    const { settings, archived, ...record } = row
    const libraryIds = this.#libraries.all(row.id).map(library => library.id)
    return { ...record, ...JSON.parse(settings), archived: Boolean(archived),
      libraryIds: permitted === undefined ? libraryIds : libraryIds.filter(id => permitted.includes(id)),
      scoped: libraryIds.length > 0 }
  }

  list({ limit = 40, offset = 0, projectIds: permittedProjects, libraryIds } = {}) {
    pageSize(limit, offset)
    const ids = permittedProjects === undefined ? undefined : projectIds(permittedProjects)
    const { filter, args } = filterLibraries(ids, 'id')
    const rows = this.#db.prepare(`SELECT id, name, settings, archived, revision, created_at AS createdAt, updated_at AS updatedAt
      FROM game_projects WHERE 1${filter} ORDER BY archived, updated_at DESC, id LIMIT ? OFFSET ?`).all(...args, limit + 1, offset)
    return { projects: rows.slice(0, limit).map(row => this.#shape(row, libraryIds)),
      nextOffset: rows.length > limit ? offset + limit : null }
  }

  get(id) {
    const row = this.#db.prepare(`SELECT id, name, settings, archived, revision, created_at AS createdAt, updated_at AS updatedAt
      FROM game_projects WHERE id = ?`).get(projectId(id))
    if (!row) throw new IndexInputError('Игровой проект не найден.', { code: 'project-not-found' })
    return this.#shape(row)
  }

  save(input, id = null) {
    const { name, settings, libraryIds, archived } = projectSettings(input)
    if (id !== null) projectId(id)
    return transaction(this.#db, () => {
      const stored = id && this.get(id)
      if (stored && (!Number.isSafeInteger(input.revision) || input.revision !== stored.revision)) {
        throw new IndexConflictError('Проект уже изменился. Откройте сохранённую версию.', { code: 'project-changed' })
      }
      const available = this.#db.prepare('SELECT enabled FROM libraries WHERE id = ?')
      for (const library of libraryIds) {
        if (!available.get(library)?.enabled && !stored?.libraryIds.includes(library)) {
          throw new IndexInputError('Выберите подключённые библиотеки.', { code: 'project-libraries-missing' })
        }
      }
      const now = timeNow()
      const key = id ?? randomUUID()
      const savedTarget = settings.engine === 'defold' && input.defoldTarget === undefined && stored?.defoldTarget
      this.#writeProject(key, name, { ...settings, ...(savedTarget && { defoldTarget: savedTarget }),
        ...(stored?.packageJobId && { packageJobId: stored.packageJobId }) },
        archived, libraryIds, now)
      if (!stored) this.#insertCollection(key, input.language === 'en' ? 'Shortlist' : 'Отбор', now)
      return this.get(key)
    })
  }

  #writeProject(id, name, settings, archived, libraryIds, now) {
    this.#db.prepare(`INSERT INTO game_projects (id, name, settings, revision, archived, created_at, updated_at)
      VALUES (?, ?, ?, 1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, settings = excluded.settings,
        revision = revision + 1, archived = excluded.archived, updated_at = excluded.updated_at`)
      .run(id, name, JSON.stringify(settings), Number(archived), now, now)
    this.#db.prepare('DELETE FROM game_project_libraries WHERE project_id = ?').run(id)
    const insert = this.#db.prepare('INSERT INTO game_project_libraries VALUES (?, ?)')
    for (const library of libraryIds) insert.run(id, library)
  }

  fromDefoldPackage(id, libraryId, name, groups) {
    const validated = projectSettings({ name, engine: 'defold', libraryIds: [libraryId] })
    return transaction(this.#db, () => {
      const prior = this.#db.prepare('SELECT settings FROM game_projects WHERE id = ?').get(projectId(id))
      if (prior) {
        if (JSON.parse(prior.settings).packageJobId !== id) throw new IndexConflictError('Идентификатор проекта уже занят.')
        return { project: this.get(id), collections: this.collections(id), reused: true }
      }
      const available = this.#db.prepare(`SELECT 1 FROM assets a JOIN libraries l ON l.id = a.library_id
        WHERE a.id = ? AND a.hash = ? AND a.library_id = ? AND a.missing_since IS NULL AND l.enabled = 1`)
      if (!groups.length || groups.some(group => group.some(({ id, hash }) => !available.get(id, hash, libraryId)))) {
        throw new IndexConflictError('Файлы импорта изменились. Пересканируйте библиотеку.')
      }
      const now = timeNow()
      this.#writeProject(id, validated.name, { ...validated.settings, packageJobId: id }, false, [libraryId], now)
      const insert = this.#db.prepare('INSERT INTO game_collection_assets VALUES (?, ?, ?)')
      for (const [index, group] of groups.entries()) {
        const name = groups.length === 1 ? 'Ассеты пакета' : 'Ассеты пакета ' + (index + 1)
        const collection = this.#insertCollection(id, name, now)
        for (let member = group.length - 1; member >= 0; member--) insert.run(collection.id, group[member].id, now)
      }
      return { project: this.get(id), collections: this.collections(id), reused: false }
    })
  }

  collections(id, { libraryIds } = {}) {
    const project = this.get(id)
    const { filter, args } = filterLibraries(libraryScope(project, libraryIds))
    return this.#db.prepare(`SELECT ${collectionFields}, (
      SELECT count(*) FROM game_collection_assets m JOIN assets a ON a.id = m.asset_id
      WHERE m.collection_id = c.id${filter}
    ) AS count FROM game_collections c WHERE c.project_id = ? ORDER BY c.created_at, c.rowid`).all(...args, id)
  }

  defoldCollections({ offset = 0 } = {}) {
    const limit = 30
    pageSize(limit, offset)
    const rows = this.#db.prepare(`SELECT ${collectionFields}, p.name AS projectName
      FROM game_collections c JOIN game_projects p ON p.id = c.project_id
      WHERE p.archived = 0 AND json_extract(p.settings, '$.engine') = 'defold'
        AND EXISTS (SELECT 1 FROM game_collection_assets m JOIN assets a ON a.id = m.asset_id
          JOIN libraries l ON l.id = a.library_id
          WHERE m.collection_id = c.id AND l.enabled = 1 AND a.missing_since IS NULL AND a.hash IS NOT NULL
            AND (NOT EXISTS (SELECT 1 FROM game_project_libraries WHERE project_id = p.id)
              OR EXISTS (SELECT 1 FROM game_project_libraries WHERE project_id = p.id AND library_id = a.library_id)))
      ORDER BY p.updated_at DESC, p.id, c.created_at, c.rowid LIMIT ? OFFSET ?`).all(limit + 1, offset)
    return { collections: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null }
  }

  createCollection(id, input) {
    return transaction(this.#db, () => {
      if (this.get(id).archived) throw new IndexConflictError('Восстановите проект, чтобы добавить коллекцию.', { code: 'project-restore-to-create' })
      return this.#insertCollection(id, input)
    })
  }

  #insertCollection(id, input, now = timeNow()) {
    const name = projectText(input, 80, true)
    const key = name.normalize('NFKC').toLowerCase()
    const uuid = randomUUID()
    const { changes } = this.#db.prepare(`INSERT INTO game_collections VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(project_id, name_key) DO NOTHING`).run(uuid, id, name, key, now)
    if (!changes) throw new IndexConflictError('Коллекция с таким названием уже есть.', { code: 'project-collection-exists' })
    return { id: uuid, projectId: id, name, createdAt: now, count: 0 }
  }

  collection(id, collectionId) {
    const collection = this.#db.prepare(`SELECT ${collectionFields} FROM game_collections c WHERE c.id = ? AND c.project_id = ?`)
      .get(projectId(collectionId), projectId(id))
    if (!collection) throw new IndexInputError('Коллекция проекта не найдена.', { code: 'project-collection-missing' })
    return collection
  }

  members(id, collectionId, { limit = 30, offset = 0, libraryIds } = {}) {
    pageSize(limit, offset)
    const project = this.get(id)
    const collection = this.collection(id, collectionId)
    const { filter, args } = filterLibraries(libraryScope(project, libraryIds))
    const rows = this.#db.prepare(`SELECT ${assetFields}, m.added_at AS addedAt
      FROM ${assetTables} JOIN game_collection_assets m ON m.asset_id = a.id
      WHERE m.collection_id = ?${filter} ORDER BY m.added_at DESC, m.rowid DESC LIMIT ? OFFSET ?`)
      .all(collectionId, ...args, limit + 1, offset)
    return { collection, assets: rows.slice(0, limit).map(shapeAsset), nextOffset: rows.length > limit ? offset + limit : null }
  }

  updateMembers(id, collectionId, input) {
    const assetIds = projectIds(input?.assetIds)
    if (!assetIds.length || !['add', 'remove'].includes(input?.action)) {
      throw new IndexInputError('Выберите файлы и действие.', { code: 'project-member-action' })
    }
    return transaction(this.#db, () => {
      const project = this.get(id)
      if (project.archived) throw new IndexConflictError('Восстановите проект, чтобы изменить коллекцию.', { code: 'project-restore-to-edit' })
      this.collection(id, collectionId)
      const { filter, args } = filterLibraries(libraryScope(project))
      const find = this.#db.prepare(`SELECT 1 FROM ${assetTables} WHERE a.id = ? AND l.enabled = 1 AND a.missing_since IS NULL${filter}`)
      if (input.action === 'add' && assetIds.some(assetId => !find.get(assetId, ...args))) {
        throw new IndexInputError('Один из выбранных файлов недоступен в библиотеках проекта.', { code: 'project-member-unavailable' })
      }
      const statement = this.#db.prepare(input.action === 'add' ?
        'INSERT OR IGNORE INTO game_collection_assets VALUES (?, ?, ?)' :
        'DELETE FROM game_collection_assets WHERE collection_id = ? AND asset_id = ?')
      const extra = input.action === 'add' ? [timeNow()] : []
      return { changed: assetIds.reduce((count, assetId) => count + statement.run(collectionId, assetId, ...extra).changes, 0) }
    })
  }

  candidates(scope, { terms, types, maxTriangles, maxFileMiB, limit, visual = false, preferredFormats = [] }) {
    if (visual && !terms.length) return []
    const { filter: libraries, args: libraryArgs } = filterLibraries(scope)
    const join = visual ? visualSearchJoin :
      terms.length ? ' JOIN asset_intelligence_search ON asset_intelligence_search.rowid = a.rowid' : ''
    const relevance = visual ? 'bm25(preview_intelligence_search), p.analyzed_at DESC, ' :
      terms.length ? 'bm25(asset_intelligence_search, 5, 1, 4, 3), ' : ''
    const match = terms.length ? ' AND ' + (visual ? 'preview_intelligence_search' : 'asset_intelligence_search') + ' MATCH ?' : ''
    // FTS terms are normalized letter/number tokens from the catalog vocabulary.
    const args = terms.length ? [terms.map(term => '"' + term + '"').join(' OR ')] : []
    const type = 'json_extract(i.profile, \'$.type\')'
    const kind = types.length ? ` AND ${type} IN (${types.map(() => '?').join(',')})` : ` AND ${type} <> 'other'`
    const triangles = maxTriangles === null ? '' : " AND (a.kind <> 'model' OR i.triangles BETWEEN 1 AND ?)"
    const size = maxFileMiB === null ? '' : ' AND a.size <= ?'
    const portable = preferredFormats.length ? `(a.ext IN (${preferredFormats.map(() => '?').join(',')})) DESC, ` : ''
    return this.#db.prepare(`SELECT ${assetFields}, i.name_terms AS nameTerms, i.path_terms AS pathTerms,
      i.technical_terms AS technicalTerms, i.metadata_terms AS metadataTerms${visual ? visualSearchFields : ''}
      FROM ${assetTables}${join}
      WHERE l.enabled = 1 AND a.missing_since IS NULL AND a.review <> 'excluded'
      ${libraries}${match}${kind}${triangles}${size}
      ORDER BY ${relevance}${portable}(a.review = 'candidate') DESC, a.name COLLATE NOCASE, a.id LIMIT ?`)
      .all(...libraryArgs, ...args, ...types, ...(triangles ? [maxTriangles] : []),
        ...(size ? [maxFileMiB * 1024 ** 2] : []), ...preferredFormats, limit)
      .map(({ nameTerms, pathTerms, technicalTerms, metadataTerms, visualTerms, visualLanguage, visualKey,
        visualDigest, visualDate, visualModel, visualProvider, ...asset }) => ({
        asset: shapeAsset(asset),
        evidence: { name: nameTerms, path: pathTerms, technical: technicalTerms, metadata: metadataTerms },
        ...(visual && { visual: { terms: visualTerms, language: visualLanguage, key: visualKey, digest: visualDigest,
          analyzedAt: visualDate, model: visualModel, providerKey: visualProvider } }),
      }))
  }
}
