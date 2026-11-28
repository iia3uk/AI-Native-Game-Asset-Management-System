import { classifyAsset } from '../../catalog/intelligence/classify.mjs'
import { embeddingDocument } from '../../catalog/embeddings/document.mjs'

const facts = `SELECT a.rowid, a.name, a.path, a.ext, a.kind, a.category, a.tags, a.note, a.license, p.report
  FROM assets a LEFT JOIN asset_analysis p ON a.id = p.asset_id`

export class IntelligenceRecords {
  #find
  #save

  constructor(db) {
    this.#find = db.prepare(facts + ' WHERE a.id = ?')
    this.#save = db.prepare(`
      INSERT INTO asset_intelligence (rowid, profile, triangles, name_terms, path_terms, technical_terms, metadata_terms, embedding_key)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(rowid) DO UPDATE SET profile = excluded.profile, triangles = excluded.triangles,
        name_terms = excluded.name_terms, path_terms = excluded.path_terms,
        technical_terms = excluded.technical_terms, metadata_terms = excluded.metadata_terms, embedding_key = excluded.embedding_key
      WHERE (profile, triangles, name_terms, path_terms, technical_terms, metadata_terms, embedding_key) IS NOT
        (excluded.profile, excluded.triangles, excluded.name_terms, excluded.path_terms,
         excluded.technical_terms, excluded.metadata_terms, excluded.embedding_key)
    `)
  }

  refresh(id) {
    this.#record(this.#find.get(id))
  }

  backfill(db) {
    for (const row of db.prepare(facts).iterate()) this.#record(row)
  }

  #record(row) {
    const product = classifyAsset(row, row.report ? JSON.parse(row.report) : null)
    const { profile, triangles, nameTerms, pathTerms, technicalTerms, metadataTerms } = product
    this.#save.run(row.rowid, JSON.stringify(profile), triangles, nameTerms, pathTerms, technicalTerms,
      metadataTerms, embeddingDocument(row.name, profile).key)
  }
}
