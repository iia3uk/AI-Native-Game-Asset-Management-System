import { pathKey } from '../../files/asset-files.mjs'
import { thumbnailFormats } from '../../thumbnails/thumbnail-input.mjs'
import { visualDistance } from '../../catalog/similarity/visual.mjs'
import { IndexInputError } from '../index-errors.mjs'
import { assetMetadataFilter } from './metadata-filter.mjs'

const active = 'l.enabled = 1 AND a.missing_since IS NULL'
const assets = 'assets a JOIN libraries l ON l.id = a.library_id'
const eligible = `a.hash IS NOT NULL AND a.ext IN (${Array.from(thumbnailFormats, format => "'" + format + "'").join(',')})`
const current = `s.asset_id = a.id AND s.source_hash = a.hash AND s.path_key = a.path_key
  AND NOT EXISTS (
    SELECT 1 FROM similarity_buffers b LEFT JOIN assets f ON f.library_id = a.library_id AND f.path_key = b.path_key
      AND f.missing_since IS NULL
    WHERE b.asset_id = s.asset_id AND f.hash IS NOT b.hash
  )`
const catalog = assets + ' JOIN asset_similarity s ON ' + current
const summary = 'a.id, a.library_id AS libraryId, l.name AS library, a.name, a.path, a.ext, a.kind, a.size'
const sources = new Map([['bytes', 'a.hash'], ['geometry', 's.geometry_hash'], ['visual', 's.visual_hash']])
const maxCandidates = 50_000
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/
const validId = id => typeof id === 'string' && uuid.test(id)

function scope({ libraryId, libraryIds }) {
  if (libraryId && !validId(libraryId)) throw new IndexInputError('Некорректная библиотека.')
  const ids = libraryId ? [libraryId].filter(id => !libraryIds || libraryIds.includes(id)) : libraryIds
  if (!ids) return { where: active, args: [] }
  if (!Array.isArray(ids) || ids.length > 100 || ids.some(id => !validId(id))) {
    throw new IndexInputError('Некорректный список библиотек.')
  }
  const filter = ids.length ? 'a.library_id IN (' + ids.map(() => '?').join(',') + ')' : '0'
  return { where: active + ' AND ' + filter, args: ids }
}

function pagination(limit, offset = 0) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
    throw new IndexInputError('Некорректная страница результатов.')
  }
}

function groupSource(mode) {
  const key = sources.get(mode)
  if (!key) throw new IndexInputError('Неизвестный тип дубликатов.')
  return { source: mode === 'bytes' ? assets : catalog, key }
}

export class SimilarityRecords {
  #db
  #save
  #clearInputs
  #insertInput

  constructor(db) {
    this.#db = db
    this.#save = db.prepare(`INSERT INTO asset_similarity
      (asset_id, source_key, source_hash, path_key, visual_hash, geometry_hash, descriptor, image_sha256) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(asset_id) DO UPDATE SET source_key = excluded.source_key, source_hash = excluded.source_hash,
      path_key = excluded.path_key, visual_hash = excluded.visual_hash, geometry_hash = excluded.geometry_hash,
      descriptor = excluded.descriptor, image_sha256 = excluded.image_sha256`)
    this.#clearInputs = db.prepare('DELETE FROM similarity_buffers WHERE asset_id = ?')
    this.#insertInput = db.prepare('INSERT OR IGNORE INTO similarity_buffers VALUES (?, ?, ?)')
  }

  // Called under the thumbnail worker's existing publication transaction and lease.
  save(plan, { visualHash, geometryHash = null, descriptor, imageHash = null }) {
    this.#save.run(plan.id, plan.key, plan.hash, pathKey(plan.path), visualHash, geometryHash, descriptor, imageHash)
    this.#clearInputs.run(plan.id)
    for (const dependency of plan.dependencies) this.#insertInput.run(plan.id, pathKey(dependency.path), dependency.hash)
  }

  fresh(plan) {
    return Boolean(this.#db.prepare('SELECT 1 FROM asset_similarity WHERE asset_id = ? AND source_key = ? AND path_key = ?')
      .get(plan.id, plan.key, pathKey(plan.path)))
  }

  previewDigest(plan) {
    return this.#db.prepare('SELECT image_sha256 FROM asset_similarity WHERE asset_id = ? AND source_key = ? AND path_key = ?')
      .get(plan.id, plan.key, pathKey(plan.path))?.image_sha256
  }

  coverage(libraryId, kind = 'all', assetFilter) {
    const { where, args } = scope({ libraryId })
    const filter = assetMetadataFilter(assetFilter)
    return this.#db.prepare(`SELECT count(*) AS total, count(s.asset_id) AS indexed FROM ${assets}
      LEFT JOIN asset_similarity s ON ${current} WHERE ${where} AND ${eligible}
      AND (? = 'all' OR a.kind = ?)${filter.clause}`).get(...args, kind, kind, ...filter.args)
  }

  batch(libraryId, after, limit, kind = 'all', assetFilter) {
    if (!validId(libraryId) || !this.#db.prepare('SELECT 1 FROM libraries WHERE id = ? AND enabled = 1').get(libraryId)) {
      throw new IndexInputError('Выберите подключённую библиотеку.')
    }
    pagination(limit, after)
    if (!['all', 'model', 'image'].includes(kind)) throw new IndexInputError('Некорректный тип ассетов.')
    const filter = assetMetadataFilter(assetFilter)
    return this.#db.prepare(`SELECT a.id, a.rowid AS cursor FROM ${assets} LEFT JOIN asset_similarity s ON ${current}
      WHERE ${active} AND ${eligible} AND a.library_id = ? AND a.rowid > ? AND s.asset_id IS NULL
      AND (? = 'all' OR a.kind = ?)${filter.clause} ORDER BY a.rowid LIMIT ?`).all(libraryId, after, kind, kind, ...filter.args, limit)
  }

  groupCount(mode, libraryId, assetFilter) {
    const { source, key } = groupSource(mode)
    const { where, args } = scope({ libraryId })
    const kind = mode === 'bytes' ? '' : ', a.kind'
    const filter = assetMetadataFilter(assetFilter)
    return this.#db.prepare(`SELECT COUNT(*) AS count FROM (
      SELECT 1 FROM ${source} WHERE ${where} AND ${key} IS NOT NULL${filter.clause} GROUP BY ${key}${kind} HAVING count(*) > 1
    )`).get(...args, ...filter.args).count
  }

  groups({ mode = 'bytes', libraryId, libraryIds, limit = 30, offset = 0 } = {}) {
    pagination(limit, offset)
    const { source, key } = groupSource(mode)
    const { where, args } = scope({ libraryId, libraryIds })
    // Geometry and visual digests compare portable previews within the same media category.
    const kind = mode === 'bytes' ? "''" : 'a.kind'
    const rows = this.#db.prepare(`SELECT ${key} AS key, ${kind} AS kind, COUNT(*) AS count, MIN(a.name) AS sample
      FROM ${source} WHERE ${where} AND ${key} IS NOT NULL GROUP BY ${key}, ${kind}
      HAVING count > 1 ORDER BY count DESC, ${key}, kind LIMIT ? OFFSET ?`).all(...args, limit + 1, offset)
    return { groups: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null }
  }

  members({ mode = 'bytes', key, kind = '', libraryId, libraryIds, limit = 30, offset = 0 }) {
    pagination(limit, offset)
    if (typeof key !== 'string' || !/^[\da-f]{64}$/.test(key) || (mode !== 'bytes' && !['model', 'image'].includes(kind))) {
      throw new IndexInputError('Некорректная группа дубликатов.')
    }
    const { source, key: column } = groupSource(mode)
    const { where, args } = scope({ libraryId, libraryIds })
    const filter = mode === 'bytes' ? '' : ' AND a.kind = ?'
    const rows = this.#db.prepare(`SELECT ${summary} FROM ${source} WHERE ${where} AND ${column} = ?${filter}
      ORDER BY a.name COLLATE NOCASE, a.id LIMIT ? OFFSET ?`)
      .all(...args, key, ...(filter ? [kind] : []), limit + 1, offset)
    return { assets: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null }
  }

  similar(id, { libraryId, libraryIds, limit = 12 } = {}) {
    pagination(limit)
    if (!validId(id)) throw new IndexInputError('Некорректный идентификатор.')
    const { where: queryScope, args: queryArgs } = scope({ libraryIds })
    const entry = this.#db.prepare(`SELECT a.kind, s.geometry_hash AS geometryHash, s.visual_hash AS visualHash, s.descriptor
      FROM ${catalog} WHERE ${queryScope} AND a.id = ?`).get(...queryArgs, id)
    if (!entry) return { status: 'unindexed', matches: [] }
    const { where, args } = scope({ libraryId, libraryIds })
    const rows = this.#db.prepare(`SELECT a.id, s.geometry_hash AS geometryHash, s.visual_hash AS visualHash,
      s.descriptor FROM ${catalog} WHERE ${where} AND a.kind = ? AND a.id <> ?
      ORDER BY a.rowid LIMIT ?`)
    const matches = []
    let compared = 0
    let truncated = false
    for (const { id: candidateId, geometryHash, visualHash, descriptor } of rows.iterate(...args, entry.kind, id, maxCandidates + 1)) {
      if (compared === maxCandidates) {
        truncated = true
        break
      }
      compared++
      const sameGeometry = Boolean(geometryHash && geometryHash === entry.geometryHash)
      const samePreview = visualHash === entry.visualHash
      const distance = visualDistance(entry.descriptor, descriptor)
      if (sameGeometry || samePreview || distance <= .16) matches.push({ id: candidateId, sameGeometry, samePreview, distance })
    }
    matches.sort((a, b) => Number(b.sameGeometry) - Number(a.sameGeometry) || a.distance - b.distance || a.id.localeCompare(b.id))
    const load = this.#db.prepare(`SELECT ${summary} FROM ${catalog} WHERE ${where} AND a.id = ?`)
    const visible = matches.slice(0, limit).flatMap(({ id, ...match }) => {
      const asset = load.get(...args, id)
      return asset ? [{ ...asset, ...match }] : []
    })
    return { status: 'ready', compared, truncated, matches: visible }
  }
}
