import { readFile } from 'node:fs/promises'
import { applicationId, nsisGuid } from '../../desktop/updates/install-identity.mjs'

const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
const { appId, nsis } = pkg.build
if (appId !== applicationId || !nsis || nsis.guid || nsis.perMachine !== false || nsis.allowElevation !== false || nsis.deleteAppDataOnUninstall !== false ||
    nsis.createDesktopShortcut !== true || nsis.createStartMenuShortcut === false ||
    nsis.shortcutName || nsis.menuCategory || nsis.include || nsis.script) {
  throw new Error('Installer options have changed. Review the installation test against the new installer.')
}

const guid = nsisGuid(appId)
console.log(JSON.stringify({ guid, version: pkg.version, product: pkg.productName, name: pkg.name }))
