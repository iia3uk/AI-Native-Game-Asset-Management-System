import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { absolutePath, configuredPaths, directories, executable, smallText, verifyCandidates } from '../discovery-files.mjs'
import { defoldConfig } from './config.mjs'

const editor = process.platform === 'win32' ? 'Defold.exe' : 'Defold'
const installName = /^Defold(?:[ _-]\d[^/\\]*|\.app)?$/i

export async function discoverDefold(env = process.env, home = homedir()) {
  const candidates = []
  const override = absolutePath(env.ASSET_VIEWER_DEFOLD)
  if (override) candidates.push({ path: override, source: 'configured' })
  for (const path of configuredPaths(env.PATH)) candidates.push({ path: join(path, editor), source: 'path' })
  const local = absolutePath(env.LOCALAPPDATA)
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
    const found = await executable(path)
    if (!found) return null
    const root = dirname(found)
    const config = await smallText(join(root, 'config'), 64 * 1024) ??
      (process.platform === 'darwin' ? await smallText(join(root, '../Resources/config'), 64 * 1024) : null)
    const settings = defoldConfig(config ?? '')
    const build = settings.get('build.version')
    const sha = settings.get('build.engine_sha1')
    const version = /^\d{1,3}\.\d{1,3}\.\d{1,3}(?:[-.][a-z0-9-]{1,20})?$/i.test(build) ? build : null
    const engineSha = /^[\da-f]{40}$/i.test(sha) ? sha : null
    return { executable: found, source, version, engineSha }
  })
}
