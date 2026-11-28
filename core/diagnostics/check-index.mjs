import { DatabaseSync } from 'node:sqlite'
import { parentPort, workerData } from 'node:worker_threads'
import { indexIntegrity } from '../index/integrity.mjs'
import { schemaVersion } from '../index/index-schema.mjs'

let db
let result
try {
  db = new DatabaseSync(workerData, { readOnly: true })
  db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=2000')
  const { user_version: version } = db.prepare('PRAGMA user_version').get()
  const state = version > schemaVersion ? 'newer' : version < schemaVersion ? 'older' :
    indexIntegrity(db).ok ? 'ok' : 'damaged'
  result = { state, version, expected: schemaVersion }
} catch (error) {
  // SQLite errors may include file paths or indexed values. The local UI gets a fixed status.
  const code = error.errcode & 255
  const state = code === 5 || code === 6 ? 'busy' : code === 11 || code === 26 ? 'damaged' : 'unavailable'
  result = { state, expected: schemaVersion }
} finally {
  db?.close()
}
parentPort.postMessage(result)
