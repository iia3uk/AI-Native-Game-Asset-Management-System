import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
const { appId, nsis } = pkg.build
if (!nsis || nsis.perMachine !== false || nsis.allowElevation !== false || nsis.deleteAppDataOnUninstall !== false ||
    nsis.createDesktopShortcut !== true || nsis.createStartMenuShortcut === false ||
    nsis.shortcutName || nsis.menuCategory || nsis.include || nsis.script) {
  throw new Error('Installer options have changed. Review the installation test against the new installer.')
}

// Electron Builder's fixed NSIS namespace and UUID v5 derive the registry identity from appId.
const namespace = Buffer.from('50e065bc313411e69bab38c9862bdaf3', 'hex')
const bytes = createHash('sha1').update(namespace).update(appId).digest()
bytes[6] = (bytes[6] & 0x0f) | 0x50
bytes[8] = (bytes[8] & 0x3f) | 0x80
const hex = bytes.subarray(0, 16).toString('hex')
const guid = nsis.guid ?? [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
console.log(JSON.stringify({ guid, version: pkg.version, product: pkg.productName, name: pkg.name }))
