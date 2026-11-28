const leaseMs = 30_000
const pending = `phase = 'report' AND finished_at IS NULL AND json_type(report, '$.defoldAction') = 'object'
  AND json_type(report, '$.defoldAction.result') IS NULL`
const owned = `${pending} AND json_extract(report, '$.defoldAction.owner') = ?
  AND json_extract(report, '$.defoldAction.lease') > ?`
const available = `${pending} AND COALESCE(json_extract(report, '$.defoldAction.lease'), 0) <= ?`

export class DefoldActionState {
  constructor(db) { this.db = db }

  claim(owner, time, runId) {
    const candidate = this.db.prepare(`SELECT id FROM automation_runs WHERE ${available}
      AND (? IS NULL OR id = ?) ORDER BY touched_at, rowid LIMIT 1`).get(time, runId, runId)
    if (!candidate) return undefined
    const row = this.db.prepare(`UPDATE automation_runs SET report = json_set(report,
        '$.defoldAction.owner', ?, '$.defoldAction.lease', ?)
      WHERE id = ? AND ${available}
      RETURNING id, json_extract(settings, '$.defoldTarget') AS target,
        json_extract(report, '$.defoldAction.stages') AS stages`).get(owner, time + leaseMs, candidate.id, time)
    return row && { runId: row.id, destination: JSON.parse(row.target), stages: JSON.parse(row.stages) ?? [] }
  }

  renew(runId, owner, time) {
    return this.db.prepare(`UPDATE automation_runs SET report = json_set(report, '$.defoldAction.lease', ?)
      WHERE id = ? AND ${owned}`).run(time + leaseMs, runId, owner, time).changes > 0
  }

  track(runId, owner, time, stages) {
    return this.db.prepare(`UPDATE automation_runs SET report = json_set(report, '$.defoldAction.stages', json(?))
      WHERE id = ? AND ${owned}`).run(JSON.stringify(stages), runId, owner, time).changes > 0
  }

  finish(runId, owner, time, result) {
    return this.db.prepare(`UPDATE automation_runs SET report = json_set(report, '$.defoldAction', json(?))
      WHERE id = ? AND ${owned}`).run(JSON.stringify({ result }), runId, owner, time).changes > 0
  }

  release(runId, owner) {
    this.db.prepare(`UPDATE automation_runs SET report = json_remove(report, '$.defoldAction.owner', '$.defoldAction.lease')
      WHERE id = ? AND ${pending} AND json_extract(report, '$.defoldAction.owner') = ?`).run(runId, owner)
  }
}
