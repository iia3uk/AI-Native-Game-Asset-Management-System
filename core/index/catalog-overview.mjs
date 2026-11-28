const libraryLimit = 6
const jobLimit = 6
const runLimit = 4

export function catalogOverview(db, index) {
  db.exec('BEGIN')
  try {
    const libraries = index.libraries()
    const counts = { libraries: libraries.length, assets: 0, models: 0, images: 0, bytes: 0 }
    for (const library of libraries) {
      for (const field of ['assets', 'models', 'images', 'bytes']) counts[field] += library[field]
    }
    const recent = libraries.sort((left, right) => (right.indexedAt ?? '').localeCompare(left.indexedAt ?? ''))
      .slice(0, libraryLimit).map(({ id, name, indexedAt, assets, watching, packageWatchFormats, automationWatching }) => ({
        id, name, indexedAt, assets,
        watching: watching || packageWatchFormats.length > 0 || automationWatching,
      }))
    const jobs = { ...index.jobs.queueCounts(), recent: index.jobs.queuePage({ limit: jobLimit, offset: 0 }).jobs }
    const rules = db.prepare(`SELECT count(*) AS enabled, min(r.next_at) AS nextAt FROM automation_rules r
      JOIN libraries l ON l.id = r.library_id WHERE l.enabled = 1 AND r.enabled = 1`).get()
    const { active } = db.prepare(`SELECT count(*) AS active FROM automation_runs r JOIN libraries l ON l.id = r.library_id
      WHERE l.enabled = 1 AND r.finished_at IS NULL`).get()
    const runs = db.prepare(`SELECT r.id, r.library_id AS libraryId, l.name AS libraryName,
      r.created_at AS startedAt, r.phase FROM automation_runs r JOIN libraries l ON l.id = r.library_id
      WHERE l.enabled = 1 ORDER BY (r.finished_at IS NULL) DESC, r.created_at DESC, r.rowid DESC LIMIT ?`).all(runLimit)
    const automation = { ...rules, active, recent: runs }
    db.exec('COMMIT')
    return { counts, libraries: recent, jobs, automation }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
