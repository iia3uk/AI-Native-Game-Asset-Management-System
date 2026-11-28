const pageSize = 20
const filePageSize = 50
const active = new Set(['planned', 'confirmed', 'executing'])

export function cleanupHistory(db, before = null) {
  const fields = `rowid AS cursor, id, engine, state, planned_at AS plannedAt, confirmed_at AS confirmedAt,
    finished_at AS finishedAt, interrupted, moved, skipped, bytes, json_array_length(sources) AS total`
  const scope = before === null ? '' : 'WHERE rowid < ?'
  const rows = db.prepare(`SELECT ${fields} FROM package_cleanup_operations ${scope} ORDER BY rowid DESC LIMIT ?`)
    .all(...(before === null ? [] : [before]), pageSize + 1)
  const operations = rows.slice(0, pageSize)
  return { operations, next: rows.length > pageSize ? operations.at(-1).cursor : null }
}

export function cleanupHistoryFiles(db, id, offset = 0) {
  const operation = db.prepare(`SELECT state, in_flight AS inFlight, moved + skipped >
    (SELECT count(*) FROM package_cleanup_outcomes WHERE operation_id = operation.id) AS legacy
    FROM package_cleanup_operations AS operation WHERE id = ?`).get(id)
  if (!operation) return null
  const rows = db.prepare(`SELECT source.value AS path, outcome.result
    FROM package_cleanup_operations AS operation, json_each(operation.sources) AS source
    LEFT JOIN package_cleanup_outcomes AS outcome ON outcome.operation_id = operation.id AND outcome.ordinal = source.key
    WHERE operation.id = ? AND source.key >= ? ORDER BY source.key LIMIT ?`).all(id, offset, filePageSize + 1)
  const files = rows.slice(0, filePageSize).map(({ path, result }) => ({
    path,
    result: result ?? fileState(operation, path),
  }))
  return { files, next: rows.length > filePageSize ? offset + filePageSize : null }
}

function fileState(operation, path) {
  if (path === operation.inFlight) return active.has(operation.state) ? 'in-progress' : 'unconfirmed'
  if (operation.legacy) return 'unrecorded'
  return active.has(operation.state) ? 'pending' : 'not-attempted'
}
