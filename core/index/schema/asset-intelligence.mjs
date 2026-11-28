export const assetIntelligenceSchema = `
  CREATE TABLE IF NOT EXISTS asset_intelligence (
    rowid INTEGER PRIMARY KEY REFERENCES assets(rowid) ON DELETE CASCADE,
    profile TEXT NOT NULL CHECK (json_valid(profile)),
    triangles INTEGER CHECK (triangles >= 0),
    name_terms TEXT NOT NULL,
    path_terms TEXT NOT NULL,
    technical_terms TEXT NOT NULL,
    metadata_terms TEXT NOT NULL
  ) STRICT;

  CREATE VIRTUAL TABLE IF NOT EXISTS asset_intelligence_search USING fts5(
    name_terms, path_terms, technical_terms, metadata_terms,
    content='asset_intelligence', content_rowid='rowid', tokenize='unicode61'
  );

  CREATE TRIGGER IF NOT EXISTS asset_intelligence_insert AFTER INSERT ON asset_intelligence BEGIN
    INSERT INTO asset_intelligence_search (rowid, name_terms, path_terms, technical_terms, metadata_terms)
    VALUES (new.rowid, new.name_terms, new.path_terms, new.technical_terms, new.metadata_terms);
  END;

  CREATE TRIGGER IF NOT EXISTS asset_intelligence_delete AFTER DELETE ON asset_intelligence BEGIN
    INSERT INTO asset_intelligence_search (asset_intelligence_search, rowid, name_terms, path_terms, technical_terms, metadata_terms)
    VALUES ('delete', old.rowid, old.name_terms, old.path_terms, old.technical_terms, old.metadata_terms);
  END;

  CREATE TRIGGER IF NOT EXISTS asset_intelligence_update AFTER UPDATE ON asset_intelligence BEGIN
    INSERT INTO asset_intelligence_search (asset_intelligence_search, rowid, name_terms, path_terms, technical_terms, metadata_terms)
    VALUES ('delete', old.rowid, old.name_terms, old.path_terms, old.technical_terms, old.metadata_terms);
    INSERT INTO asset_intelligence_search (rowid, name_terms, path_terms, technical_terms, metadata_terms)
    VALUES (new.rowid, new.name_terms, new.path_terms, new.technical_terms, new.metadata_terms);
  END;
`
