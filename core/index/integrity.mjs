export function indexIntegrity(db) {
  const checks = db.prepare('PRAGMA quick_check').all().map(row => row.quick_check)
  const ok = checks.length === 1 && checks[0] === 'ok' && !db.prepare('PRAGMA foreign_key_check').get()
  return { ok, checks }
}
