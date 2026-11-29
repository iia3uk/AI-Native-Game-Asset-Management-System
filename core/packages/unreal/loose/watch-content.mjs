import { join } from 'node:path'
import { inside, pathKey } from '../../../files/asset-files.mjs'
import { IndexInputError } from '../../../index/index-errors.mjs'
import { scopedPackageSource } from '../../source.mjs'
import { unrealContentFormat } from '../../watch-formats.mjs'
import { readUnrealLoose } from './inspect.mjs'
import { unrealLooseSource } from './source.mjs'

const unavailable = new Set(['EACCES', 'ENOENT', 'ENOTDIR', 'EPERM'])

export async function watchUnrealContent(db, { id, root }, discovered, protectedRoots, signal) {
  const settings = db.prepare(`SELECT settings FROM automation_rules WHERE library_id = ? AND enabled = 1
    UNION SELECT settings FROM automation_runs WHERE library_id = ? AND finished_at IS NULL`).all(id, id)
  const folders = new Map()
  for (const row of settings) {
    const { imports, formats, packageFolder } = JSON.parse(row.settings)
    if (imports === false || !formats?.includes(unrealContentFormat)) continue
    const path = packageFolder || '.'
    folders.set(pathKey(path), path)
  }
  const observations = new Map()
  let skipped = 0
  for (const [key, path] of folders) {
    signal?.throwIfAborted()
    const directory = join(root, path)
    if (protectedRoots.some(protectedRoot => inside(protectedRoot, directory) || inside(directory, protectedRoot))) {
      skipped++
      continue
    }
    try {
      const folder = await scopedPackageSource(root, path)
      if (!folder.directory) {
        skipped++
        continue
      }
      const source = await unrealLooseSource(folder, signal)
      if (source?.format !== unrealContentFormat) {
        skipped++
        continue
      }
      const prefix = path === '.' ? '' : key + '/'
      const observedHash = (entry, info) => {
        const row = discovered.get(prefix + pathKey(entry))
        return row?.size === info.size && row.mtime === info.mtimeMs && row.ctime === info.ctimeMs ? row.hash : null
      }
      const contents = await readUnrealLoose(source, { signal, observedHash })
      if (!contents.assets.some(asset => asset.hash && (asset.type === 'uasset' || asset.type === 'umap'))) {
        skipped++
        continue
      }
      observations.set(key, { path, sourceKey: contents.hash, size: contents.assets.reduce((sum, asset) => sum + asset.size, 0) })
    } catch (error) {
      signal?.throwIfAborted()
      if (!(error instanceof IndexInputError) && !unavailable.has(error.code)) throw error
      skipped++
    }
  }
  return { observations, skipped }
}

export function recordWatchedUnrealContent(db, library, { observations, skipped }, summary) {
  const stored = db.prepare('SELECT path_key, source_key FROM watched_unreal_content WHERE library_id = ?').all(library)
  if (!stored.length && !observations.size && !skipped) return
  const prior = new Map(stored.map(row => [row.path_key, row.source_key]))
  const remove = db.prepare('DELETE FROM watched_unreal_content WHERE library_id = ? AND path_key = ?')
  const save = db.prepare(`INSERT INTO watched_unreal_content (library_id, path_key, path, source_key, size) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(library_id, path_key) DO UPDATE SET path = excluded.path, source_key = excluded.source_key, size = excluded.size`)
  let changes = 0
  for (const [key, { path, sourceKey, size }] of observations) {
    if (prior.get(key) !== sourceKey) changes++
    prior.delete(key)
    save.run(library, key, path, sourceKey, size)
  }
  for (const key of prior.keys()) {
    changes++
    remove.run(library, key)
  }
  if (changes) summary.packageSourcesChanged = (summary.packageSourcesChanged ?? 0) + changes
  if (skipped) summary.unrealContentUnavailable = skipped
}
