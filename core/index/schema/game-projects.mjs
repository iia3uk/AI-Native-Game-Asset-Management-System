export const gameProjectsSchema = `
  CREATE TABLE IF NOT EXISTS game_projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    settings TEXT NOT NULL CHECK (json_valid(settings)),
    revision INTEGER NOT NULL CHECK (revision >= 1),
    archived INTEGER NOT NULL CHECK (archived IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS game_project_libraries (
    project_id TEXT NOT NULL REFERENCES game_projects(id),
    library_id TEXT NOT NULL REFERENCES libraries(id),
    PRIMARY KEY (project_id, library_id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS game_collections (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES game_projects(id),
    name TEXT NOT NULL,
    name_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (project_id, name_key)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS game_collection_assets (
    collection_id TEXT NOT NULL REFERENCES game_collections(id),
    asset_id TEXT NOT NULL REFERENCES assets(id),
    added_at TEXT NOT NULL,
    PRIMARY KEY (collection_id, asset_id)
  ) STRICT;
`
