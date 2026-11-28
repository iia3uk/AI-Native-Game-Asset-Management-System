import { descriptorBytes } from '../../catalog/similarity/visual.mjs'

export const assetSimilaritySchema = `
  CREATE TABLE IF NOT EXISTS asset_similarity (
    asset_id TEXT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
    source_key TEXT NOT NULL CHECK (length(source_key) = 64),
    source_hash TEXT NOT NULL CHECK (length(source_hash) = 64),
    path_key TEXT NOT NULL,
    visual_hash TEXT NOT NULL CHECK (length(visual_hash) = 64),
    geometry_hash TEXT CHECK (length(geometry_hash) = 64),
    descriptor BLOB NOT NULL CHECK (length(descriptor) = ${descriptorBytes})
  ) STRICT;
  CREATE INDEX IF NOT EXISTS similarity_geometry ON asset_similarity(geometry_hash);
  CREATE INDEX IF NOT EXISTS similarity_visual ON asset_similarity(visual_hash);
  CREATE TABLE IF NOT EXISTS similarity_buffers (
    asset_id TEXT NOT NULL REFERENCES asset_similarity(asset_id) ON DELETE CASCADE,
    path_key TEXT NOT NULL,
    hash TEXT NOT NULL CHECK (length(hash) = 64),
    PRIMARY KEY (asset_id, path_key)
  ) STRICT;
`
