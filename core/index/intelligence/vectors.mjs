import { transaction } from '../index-schema.mjs'

const enabledAssets = `FROM assets a JOIN libraries l ON l.id = a.library_id
  JOIN asset_intelligence i ON i.rowid = a.rowid`
const active = 'l.enabled = 1 AND a.missing_since IS NULL AND l.id = ?'
const validVector = 'v.rowid = a.rowid AND v.embedding_key = i.embedding_key AND v.provider_key = ?'
const rankLimit = 50_000

export class SemanticVectors {
  #db
  #library
  #coverage
  #pending
  #save

  constructor(db) {
    this.#db = db
    this.#library = db.prepare('SELECT id FROM libraries WHERE id = ? AND enabled = 1')
    this.#coverage = db.prepare(`SELECT count(*) AS total, count(v.rowid) AS indexed ${enabledAssets}
      LEFT JOIN asset_vectors v ON ${validVector} WHERE ${active}`)
    this.#pending = db.prepare(`SELECT a.id, a.name, i.profile, i.embedding_key AS key ${enabledAssets}
      LEFT JOIN asset_vectors v ON ${validVector} WHERE ${active} AND v.rowid IS NULL ORDER BY a.rowid LIMIT ?`)
    this.#save = db.prepare(`INSERT INTO asset_vectors (rowid, provider_key, embedding_key, vector)
      SELECT a.rowid, ?, i.embedding_key, ? ${enabledAssets}
      WHERE ${active} AND a.id = ? AND i.embedding_key = ?
      ON CONFLICT(rowid) DO UPDATE SET provider_key = excluded.provider_key,
        embedding_key = excluded.embedding_key, vector = excluded.vector`)
  }

  hasLibrary(libraryId) {
    return Boolean(this.#library.get(libraryId))
  }

  coverage(libraryId, providerKey) {
    const { total, indexed } = this.#coverage.get(providerKey, libraryId)
    return { total, indexed }
  }

  pending(libraryId, providerKey, limit) {
    return this.#pending.all(providerKey, libraryId, limit)
  }

  save(libraryId, providerKey, documents, vectors) {
    return transaction(this.#db, () => documents.reduce((written, { id, key }, index) =>
      written + this.#save.run(providerKey, vectors[index], libraryId, id, key).changes, 0))
  }

  rank({ libraryId, kind, triangles, providerKey, query, limit }) {
    const args = [providerKey, libraryId]
    let conditions = active
    if (kind) {
      conditions += ' AND a.kind = ?'
      args.push(kind)
    }
    if (triangles !== null) {
      conditions += ' AND i.triangles BETWEEN 1 AND ?'
      args.push(triangles)
    }
    const candidates = this.#db.prepare(`SELECT a.id, v.vector ${enabledAssets}
      JOIN asset_vectors v ON ${validVector} WHERE ${conditions} ORDER BY a.rowid LIMIT ?`)
    const queryValues = new Float32Array(query.length / 4)
    for (let i = 0; i < queryValues.length; i++) queryValues[i] = query.readFloatLE(i * 4)
    const candidateLimit = Math.min(rankLimit, Math.floor(24_000_000 / queryValues.length))
    const scores = []
    let compared = 0
    let incompatible = 0
    let truncated = false
    for (const { id, vector } of candidates.iterate(...args, candidateLimit + 1)) {
      if (compared + incompatible === candidateLimit) {
        truncated = true
        break
      }
      if (vector.length !== query.length) {
        incompatible++
        continue
      }
      compared++
      const bytes = new DataView(vector.buffer, vector.byteOffset, vector.length)
      let score = 0
      for (let i = 0; i < queryValues.length; i++) score += queryValues[i] * bytes.getFloat32(i * 4, true)
      if (score > 0) scores.push({ id, score })
    }
    scores.sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
    return { matches: scores.slice(0, limit), compared, incompatible, truncated }
  }
}
