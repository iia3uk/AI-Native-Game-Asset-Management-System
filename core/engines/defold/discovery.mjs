import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { absolutePath, configuredPaths, directories, executable, smallJson, smallText, verifyCandidates } from '../discovery-files.mjs'
import { defoldConfig } from './config.mjs'
import { defoldSha1, defoldVersion } from './build-target.mjs'

const editor = process.platform === 'win32' ? 'Defold.exe' : 'Defold'
const installName = /^Defold(?:[ _-]\d[^/\\]*|\.app)?$/i

export async function readDefoldInstallation(path) {
  const found = await executable(path)
  if (!found) return null
  const launcher = dirname(found)
  let root = launcher
  let config = await smallText(join(root, 'config'), 64 * 1024)
  if (config === null && process.platform === 'darwin') {
    root = join(launcher, '../Resources')
    config = await smallText(join(root, 'config'), 64 * 1024)
  }
  const settings = defoldConfig(config ?? '')
  const version = defoldVersion(settings.get('build.version'))
  const engineSha = defoldSha1(settings.get('build.engine_sha1'))
  return { executable: found, root, settings, version, engineSha }
}

export async function discoverDefold(env = process.env, home = homedir()) {
  const candidates = []
  const override = absolutePath(env.ASSET_VIEWER_DEFOLD)
  if (override) candidates.push({ path: override, source: 'configured' })
  for (const path of configuredPaths(env.PATH)) candidates.push({ path: join(path, editor), source: 'path' })
  const local = absolutePath(env.LOCALAPPDATA)
  if (process.platform === 'win32' && local) {
    const history = await smallJson(join(local, 'Defold', 'installations.json'))
    for (const item of Array.isArray(history) ? history.slice(0, 64) : []) {
      const path = absolutePath(item?.launcherPath)
      if (path && /(?:^|[\\/])Defold\.exe$/i.test(path)) candidates.push({ path, source: 'defold-history' })
    }
  }
  const roots = process.platform === 'win32' ?
    [env.ProgramFiles, env['ProgramFiles(x86)'], ...(local ? [local, join(local, 'Programs'), join(local, 'CodexCliTools')] : [])] :
    process.platform === 'darwin' ? ['/Applications', join(home, 'Applications')] : ['/opt', join(home, '.local/opt')]
  for (const base of roots.filter(absolutePath)) {
    const names = await directories(base, name => installName.test(name))
    names.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    for (const name of names) {
      const root = join(base, name)
      for (const path of process.platform === 'darwin' ? [join(root, 'Contents/MacOS', editor)] :
        [join(root, editor), join(root, 'Defold', editor)]) candidates.push({ path, source: 'standard' })
    }
  }
  return verifyCandidates(candidates, async ({ path, source }) => {
    const found = await readDefoldInstallation(path)
    if (!found || (source === 'defold-history' && (!found.version || !found.engineSha))) return null
    return { executable: found.executable, source, version: found.version, engineSha: found.engineSha }
  })
}
