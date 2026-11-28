export const automationSchema = `
  CREATE TABLE IF NOT EXISTS automation_rules (
    library_id TEXT PRIMARY KEY REFERENCES libraries(id),
    enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
    settings TEXT NOT NULL CHECK (json_valid(settings)),
    revision INTEGER NOT NULL DEFAULT 1,
    next_at INTEGER,
    pending_scan_id TEXT REFERENCES processing_jobs(id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS automation_runs (
    id TEXT PRIMARY KEY,
    library_id TEXT NOT NULL REFERENCES libraries(id),
    trigger TEXT NOT NULL CHECK (trigger IN ('initial','change','interval','manual')),
    phase TEXT NOT NULL CHECK (phase IN ('scan','import','preview','report','complete','partial','failed','cancelled')),
    settings TEXT NOT NULL CHECK (json_valid(settings)),
    created_at INTEGER NOT NULL,
    touched_at INTEGER NOT NULL,
    finished_at INTEGER,
    scan_job_id TEXT REFERENCES processing_jobs(id),
    report TEXT CHECK (json_valid(report)),
    error TEXT
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS one_active_automation_per_library ON automation_runs(library_id)
    WHERE finished_at IS NULL;
  CREATE INDEX IF NOT EXISTS automation_history ON automation_runs(library_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS automation_run_jobs (
    run_id TEXT NOT NULL REFERENCES automation_runs(id) ON DELETE CASCADE,
    job_id TEXT NOT NULL REFERENCES processing_jobs(id),
    PRIMARY KEY (run_id, job_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS automation_runs_by_job ON automation_run_jobs(job_id);
  CREATE TABLE IF NOT EXISTS automation_run_targets (
    run_id TEXT NOT NULL REFERENCES automation_runs(id) ON DELETE CASCADE,
    library_id TEXT NOT NULL REFERENCES libraries(id),
    cursor INTEGER,
    scan_job_id TEXT REFERENCES processing_jobs(id),
    report TEXT CHECK (json_valid(report)),
    PRIMARY KEY (run_id, library_id)
  ) STRICT;
`
