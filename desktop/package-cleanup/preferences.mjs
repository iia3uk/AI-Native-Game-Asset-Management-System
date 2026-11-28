import { randomUUID } from 'node:crypto'
import { rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readBoundedText } from '../../core/files/asset-files.mjs'

const name = 'package-cleanup.json'

export async function migrateCleanupPreferences(directory) {
  const json = await readBoundedText(directory, name, 4096)
  let data
  try { data = JSON.parse(json) } catch { data = null }
  if (!data || data.version === 2) return
  const temporary = join(directory, 'package-cleanup-' + randomUUID() + '.tmp')
  try {
    await writeFile(temporary, JSON.stringify({ version: 2, requireConfirmation: true }), { flag: 'wx', mode: 0o600 })
    await rename(temporary, join(directory, name))
  } finally {
    await rm(temporary, { force: true })
  }
}
