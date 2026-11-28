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
