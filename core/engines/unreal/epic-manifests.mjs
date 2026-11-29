import { opendir } from 'node:fs/promises'
import { join } from 'node:path'
import { absolutePath, smallJson } from '../discovery-files.mjs'

const engineName = /^UE_(\d{1,3}\.\d{1,3}(?:\.\d{1,3})?)$/i

export async function epicManifestRoots(programData) {
  const directory = join(programData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')
  const roots = []
  try {
    let visited = 0
    for await (const entry of await opendir(directory)) {
      if (++visited > 512) break
      if (!entry.isFile() || !/\.item$/i.test(entry.name)) continue
      const manifest = await smallJson(join(directory, entry.name), 256 * 1024)
      const name = typeof manifest?.AppName === 'string' && engineName.exec(manifest.AppName)
      const root = absolutePath(manifest?.InstallLocation)
      if (!name || !root || manifest.bIsIncompleteInstall === true) continue
      roots.push({ root, source: 'epic-launcher', association: name[1] })
      if (roots.length >= 64) break
    }
  } catch {
    // The Launcher may have no manifest directory or be replacing its files.
  }
  return roots
}
