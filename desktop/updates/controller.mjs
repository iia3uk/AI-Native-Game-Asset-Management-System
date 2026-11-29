import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'

const versionPattern = /^(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})$/

export function validWindowsUpdate(info, current) {
  if (typeof info?.version !== 'string' || !versionPattern.test(info.version) || !versionPattern.test(current) ||
      info.tag !== 'v' + info.version ||
      !Array.isArray(info.files) || info.files.length !== 1 || info.packages) return null
  const currentParts = current.split('.').map(Number)
  const change = info.version.split('.').map((part, i) => Number(part) - currentParts[i]).find(Boolean)
  const [file] = info.files
  if (!(change > 0) || file?.url !== `Asset-Viewer-${info.version}-x64-Setup.exe` ||
      !/^[a-zA-Z0-9+/]{86}==$/.test(file.sha512) ||
      !Number.isSafeInteger(file.size) || file.size <= 0 || file.size >= 2 * 1024 ** 3) return null
  return { version: info.version, size: file.size, digest: file.sha512 }
}

async function verifyDownloadedSetup(path, { size, digest }) {
  const file = await stat(path)
  if (!file.isFile() || file.size !== size) return false
  const hash = createHash('sha512')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('base64') === digest
}

export function updateController({ updater, version, confirm, install, reportError, verify = verifyDownloadedSetup }) {
  let busy = false
  let ready = null

  async function offerInstall(language) {
    if (!await confirm('install', ready.update, language)) return 'ready'
    if (!await verify(ready.path, ready.update).catch(() => false)) {
      ready = null
      throw new Error('Downloaded update no longer matches the release manifest')
    }
    await install()
    return 'installing'
  }

  return async language => {
    if (busy) return 'busy'
    busy = true
    try {
      if (ready) return await offerInstall(language)
      const result = await updater.checkForUpdates()
      if (!result?.isUpdateAvailable) return 'current'
      const update = validWindowsUpdate(result.updateInfo, version)
      if (!update) throw new Error('Unexpected Windows release manifest')
      if (!await confirm('download', update, language)) return 'later'
      const [path] = await updater.downloadUpdate()
      if (!path) throw new Error('Windows Setup was not downloaded')
      ready = { path, update }
      return await offerInstall(language)
    } catch (error) {
      reportError(error)
      return 'failed'
    } finally {
      busy = false
    }
  }
}
