import { transaction } from '../index-schema.mjs'
import { visualReportTerms } from '../../catalog/vision/search-terms.mjs'

export class PreviewReports {
  #db
  #index
  #read
  #write

  constructor(db, index) {
    this.#db = db
    this.#index = index
    this.#read = db.prepare(`SELECT provider_key AS providerKey, provider_host AS host, model, analyzed_at AS analyzedAt, report
      FROM preview_intelligence WHERE asset_id = ? AND language = ? AND source_key = ? AND image_sha256 = ?`)
    this.#write = db.prepare(`INSERT INTO preview_intelligence
      (asset_id, language, source_key, image_sha256, provider_key, provider_host, model, analyzed_at, report, search_terms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (asset_id, language) DO UPDATE SET
      source_key = excluded.source_key, image_sha256 = excluded.image_sha256, provider_key = excluded.provider_key,
      provider_host = excluded.provider_host, model = excluded.model, analyzed_at = excluded.analyzed_at,
      report = excluded.report, search_terms = excluded.search_terms`)
  }

  read(plan, language, digest) {
    if (!digest) return null
    const row = this.#read.get(plan.id, language, plan.key, digest)
    return row ? { ...row, report: JSON.parse(row.report) } : null
  }

  save(plan, language, digest, provider, result) {
    return transaction(this.#db, () => {
      const current = this.#index.thumbnailSource(plan.id)
      if (current?.key !== plan.key || current.path !== plan.path || this.#index.similarity.previewDigest(current) !== digest) return null
      this.#write.run(plan.id, language, plan.key, digest, provider.key, provider.host, provider.model,
        new Date().toISOString(), JSON.stringify(result), visualReportTerms(result))
      return this.read(current, language, digest)
    })
  }
}
