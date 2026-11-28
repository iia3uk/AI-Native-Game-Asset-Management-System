import { lstat, opendir } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { checkedPath } from '../../files/asset-files.mjs'

const sidecarExtensions = ['.uexp', '.ubulk', '.uptnl', '.m.ubulk', '.m.uexp', '.m.uptnl']

export async function cleanupProjectProtected(path, signal, inspected) {
  try {
    const parent = dirname(path)
    const stem = basename(path, extname(path)).toLowerCase()
    for (let directory = parent; ; directory = dirname(directory)) {
      signal?.throwIfAborted()
      let sidecars = inspected?.get(directory)
      if (sidecars === undefined) {
        sidecars = await inspectDirectory(directory, signal)
        inspected?.set(directory, sidecars)
      }
      if (!sidecars || (directory === parent && sidecarExtensions.some(ext => sidecars.has(stem + ext)))) return true
      if (directory === dirname(directory)) return false
    }
  } catch {
    signal?.throwIfAborted()
    return true
  }
}

async function inspectDirectory(directory, signal) {
  if (!await checkedPath(directory, directory)) return null
  for (const marker of ['ProjectSettings/ProjectVersion.txt', 'Packages/manifest.json']) {
    if (await lstat(join(directory, marker)).catch(error => {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null
      throw error
    })) return null
  }
  let visited = 0
  const sidecars = new Set()
  for await (const entry of await opendir(directory)) {
    signal?.throwIfAborted()
    if (++visited > 4096 || /\.(uproject|uplugin)$/i.test(entry.name)) return null
    if (/\.(uexp|ubulk|uptnl)$/i.test(entry.name)) sidecars.add(entry.name.toLowerCase())
  }
  return sidecars
}
