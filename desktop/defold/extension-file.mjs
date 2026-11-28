import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { app, ipcMain, shell } from 'electron'

export function bindDefoldExtensionFile({ window, origin, root }) {
  const installation = app.isPackaged ? join(process.resourcesPath, 'app.asar.unpacked') : root
  const file = join(installation, 'integrations', 'defold', 'asset_viewer.editor_script')
  ipcMain.handle('asset-viewer:reveal-defold-extension', async event => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame ||
        !event.senderFrame?.url.startsWith(origin + '/')) return false
    await access(file)
    shell.showItemInFolder(file)
    return true
  })
}
