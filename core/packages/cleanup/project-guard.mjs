import { lstat, opendir } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { checkedPath } from '../../files/asset-files.mjs'

export async function cleanupProjectProtected(path, signal) {
  try {
    const parent = dirname(path)
    const stem = basename(path, extname(path)).toLowerCase()
    const sidecar = new Set(['.uexp', '.ubulk', '.uptnl', '.m.ubulk', '.m.uexp', '.m.uptnl'].map(ext => stem + ext))
    for (let directory = parent; ; directory = dirname(directory)) {
      signal?.throwIfAborted()
      if (!await checkedPath(directory, directory)) return true
      const markers = ['ProjectSettings/ProjectVersion.txt', 'Packages/manifest.json']
      for (const marker of markers) {
        if (await lstat(join(directory, marker)).catch(error => {
          if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null
          throw error
        })) return true
      }
      let visited = 0
      for await (const entry of await opendir(directory)) {
        signal?.throwIfAborted()
        if (++visited > 4096 || /\.(uproject|uplugin)$/i.test(entry.name) ||
            (directory === parent && sidecar.has(entry.name.toLowerCase()))) return true
      }
      if (directory === dirname(directory)) return false
    }
  } catch {
    signal?.throwIfAborted()
    return true
  }
}
