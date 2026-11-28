import { randomUUID } from 'node:crypto'
import { trashPackageSources } from './plan.mjs'

export function recoverCleanupOperations(db) {
  db.prepare(`UPDATE package_cleanup_operations SET finished_at = ?, interrupted = 1,
    state = CASE WHEN state = 'planned' THEN 'cancelled'
      WHEN moved > 0 OR in_flight IS NOT NULL THEN 'partially-completed' ELSE 'failed' END
    WHERE state IN ('planned', 'confirmed', 'executing')`).run(new Date().toISOString())
}

export async function runCleanupOperation(db, { engine, files }, { confirm, recheck, trash, signal }) {
  const id = randomUUID()
  db.prepare(`INSERT INTO package_cleanup_operations (id, engine, state, sources, planned_at)
    VALUES (?, ?, 'planned', ?, ?)`).run(id, engine, JSON.stringify(files.map(({ original }) => original.path)), new Date().toISOString())
  let progress = { moved: 0, skipped: 0, bytes: 0 }
  const state = (status, interrupted = false) => {
    db.prepare(`UPDATE package_cleanup_operations SET state = ?, finished_at = ?, interrupted = ?
      WHERE id = ?`).run(status, new Date().toISOString(), Number(interrupted), id)
    return { ...progress, status, operationId: id, interrupted }
  }
  const update = next => {
    progress = next
    db.prepare(`UPDATE package_cleanup_operations SET in_flight = NULL, moved = ?, skipped = ?, bytes = ?
      WHERE id = ? AND state = 'executing'`).run(next.moved, next.skipped, next.bytes, id)
  }
  try {
    if (!await confirm()) return state('cancelled')
    db.prepare(`UPDATE package_cleanup_operations SET state = 'confirmed', confirmed_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), id)
    signal.throwIfAborted()
    const eligible = recheck ? await recheck(files) : files
    const rejected = files.length - eligible.length
    db.prepare(`UPDATE package_cleanup_operations SET state = 'executing', skipped = ? WHERE id = ?`).run(rejected, id)
    progress.skipped = rejected
    await trashPackageSources({ files: eligible }, trash, signal, {
      attempting(path) {
        db.prepare(`UPDATE package_cleanup_operations SET in_flight = ? WHERE id = ? AND state = 'executing'`).run(path, id)
      },
      settled({ moved, skipped, bytes }) {
        update({ moved, skipped: skipped + rejected, bytes })
      },
    })
    return state(progress.skipped ? progress.moved ? 'partially-completed' : 'failed' : 'completed')
  } catch {
    const row = db.prepare('SELECT in_flight FROM package_cleanup_operations WHERE id = ?').get(id)
    return state(progress.moved || row.in_flight ? 'partially-completed' : 'failed', true)
  }
}
