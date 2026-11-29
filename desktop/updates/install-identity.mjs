import { createHash } from 'node:crypto'
import { realpath, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { absolutePath, registryValues } from '../../core/engines/discovery-files.mjs'
import { pathKey } from '../../core/files/asset-files.mjs'

const nsisNamespace = Buffer.from('50e065bc313411e69bab38c9862bdaf3', 'hex')
export const applicationId = 'io.github.iia3uk.assetviewer'

export function nsisGuid(appId) {
  const bytes = createHash('sha1').update(nsisNamespace).update(appId).digest()
  bytes[6] = (bytes[6] & 0x0f) | 0x50
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.subarray(0, 16).toString('hex')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export async function installedForUpdates({ platform, packaged, executable, env, product, guid }, readRegistry = registryValues) {
  if (platform !== 'win32' || !packaged || env.PORTABLE_EXECUTABLE_FILE) return false
  const key = 'HKCU\\Software\\' + guid
  const settings = await readRegistry(env, key)
  const install = absolutePath(settings.find(row => row.name.toLowerCase() === 'installlocation')?.path)
  if (!install) return false
  try {
    const [current, installed, uninstaller] = await Promise.all([
      realpath(executable), realpath(join(install, product + '.exe')),
      stat(join(install, 'Uninstall ' + product + '.exe')),
    ])
    return pathKey(current) === pathKey(installed) && uninstaller.isFile()
  } catch {
    return false
  }
}
