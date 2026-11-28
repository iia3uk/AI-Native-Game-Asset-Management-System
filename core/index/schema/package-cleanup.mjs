export const packageCleanup = `
  CREATE TABLE IF NOT EXISTS package_cleanup_operations (
    id TEXT PRIMARY KEY,
    engine TEXT NOT NULL CHECK (engine IN ('unity', 'unreal')),
    state TEXT NOT NULL CHECK (state IN ('planned', 'confirmed', 'executing', 'completed', 'partially-completed', 'cancelled', 'failed')),
    sources TEXT NOT NULL CHECK (json_valid(sources)),
    planned_at TEXT NOT NULL,
    confirmed_at TEXT,
    finished_at TEXT,
    in_flight TEXT,
    moved INTEGER NOT NULL DEFAULT 0 CHECK (moved >= 0),
    skipped INTEGER NOT NULL DEFAULT 0 CHECK (skipped >= 0),
    bytes INTEGER NOT NULL DEFAULT 0 CHECK (bytes >= 0),
    interrupted INTEGER NOT NULL DEFAULT 0 CHECK (interrupted IN (0, 1))
  ) STRICT;
`

export const packageCleanupOutcomes = `
  CREATE TABLE IF NOT EXISTS package_cleanup_outcomes (
    operation_id TEXT NOT NULL REFERENCES package_cleanup_operations(id),
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    result TEXT NOT NULL CHECK (result IN ('moved', 'verification-failed', 'source-changed', 'recycle-failed', 'export-unverified')),
    PRIMARY KEY (operation_id, ordinal)
  ) STRICT;
`
