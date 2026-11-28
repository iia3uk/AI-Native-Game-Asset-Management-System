import { embeddingDimensions } from '../../catalog/embeddings/provider.mjs'

export const assetVectorsSchema = `
  CREATE TABLE IF NOT EXISTS asset_vectors (
    rowid INTEGER PRIMARY KEY REFERENCES assets(rowid) ON DELETE CASCADE,
    provider_key TEXT NOT NULL CHECK (length(provider_key) = 64),
    embedding_key TEXT NOT NULL CHECK (length(embedding_key) = 64),
    vector BLOB NOT NULL CHECK (typeof(vector) = 'blob' AND length(vector) BETWEEN 4 AND ${embeddingDimensions * 4}
      AND length(vector) % 4 = 0)
  );
`
