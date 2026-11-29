import { visualReportTerms } from '../../catalog/vision/search-terms.mjs'

export const previewIntelligenceSchema = `
  CREATE TABLE IF NOT EXISTS preview_intelligence (
    asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    language TEXT NOT NULL CHECK (language IN ('ru', 'en')),
    source_key TEXT NOT NULL CHECK (length(source_key) = 64),
    image_sha256 TEXT NOT NULL CHECK (length(image_sha256) = 64),
    provider_key TEXT NOT NULL CHECK (length(provider_key) = 64),
    provider_host TEXT NOT NULL,
    model TEXT NOT NULL,
    analyzed_at TEXT NOT NULL,
    report TEXT NOT NULL CHECK (json_valid(report)),
    PRIMARY KEY (asset_id, language)
  ) STRICT;
`

export function migratePreviewSearch(db) {
  if (!db.prepare('PRAGMA table_info(preview_intelligence)').all().some(column => column.name === 'search_terms')) {
    db.exec("ALTER TABLE preview_intelligence ADD COLUMN search_terms TEXT NOT NULL DEFAULT ''")
    const batch = db.prepare('SELECT rowid, report FROM preview_intelligence WHERE rowid > ? ORDER BY rowid LIMIT 500')
    const write = db.prepare('UPDATE preview_intelligence SET search_terms = ? WHERE rowid = ?')
    let cursor = 0
    for (;;) {
      const rows = batch.all(cursor)
      if (!rows.length) break
      for (const { rowid, report } of rows) write.run(visualReportTerms(JSON.parse(report)), rowid)
      cursor = rows.at(-1).rowid
    }
  }
  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS preview_intelligence_search USING fts5(
      search_terms, content='preview_intelligence', content_rowid='rowid', tokenize='unicode61');
    CREATE TRIGGER IF NOT EXISTS preview_search_insert AFTER INSERT ON preview_intelligence BEGIN
      INSERT INTO preview_intelligence_search(rowid, search_terms) VALUES (new.rowid, new.search_terms);
    END;
    CREATE TRIGGER IF NOT EXISTS preview_search_update AFTER UPDATE OF search_terms ON preview_intelligence
      WHEN old.search_terms <> new.search_terms BEGIN
      INSERT INTO preview_intelligence_search(preview_intelligence_search, rowid, search_terms)
        VALUES ('delete', old.rowid, old.search_terms);
      INSERT INTO preview_intelligence_search(rowid, search_terms) VALUES (new.rowid, new.search_terms);
    END;
    CREATE TRIGGER IF NOT EXISTS preview_search_delete AFTER DELETE ON preview_intelligence BEGIN
      INSERT INTO preview_intelligence_search(preview_intelligence_search, rowid, search_terms)
        VALUES ('delete', old.rowid, old.search_terms);
    END;
    INSERT INTO preview_intelligence_search(preview_intelligence_search) VALUES ('rebuild');
  `)
}
