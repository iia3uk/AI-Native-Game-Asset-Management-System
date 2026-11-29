import { dialog, ipcMain } from 'electron'
import { readSelectedUnrealEditor } from '../../core/engines/unreal/discovery.mjs'
import { readUnrealEditor, saveUnrealEditor } from '../../core/engines/unreal/editor-preferences.mjs'

export function bindUnrealEditorSettings({ window, origin, config }) {
  if (process.platform !== 'win32') return
  let editing = false
  ipcMain.handle('asset-viewer:unreal-editor', async (event, action, language) => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame ||
        !event.senderFrame?.url.startsWith(origin + '/') || !['list', 'choose', 'clear'].includes(action)) return null
    if (action === 'list') return { path: await readUnrealEditor(config) }
    if (editing) return null
    editing = true
    try {
      if (action === 'clear') {
        await saveUnrealEditor(config, null)
        return { path: null, changed: true }
      }
      const english = language === 'en'
      const picked = await dialog.showOpenDialog(window, {
        title: english ? 'Choose Unreal Editor' : 'Укажите файл Unreal Editor',
        buttonLabel: english ? 'Use this file' : 'Выбрать файл',
        defaultPath: (await readUnrealEditor(config)) ?? undefined,
        properties: ['openFile'],
        filters: [{ name: 'Unreal Editor', extensions: ['exe'] }],
      })
      if (picked.canceled) return null
      const verified = await readSelectedUnrealEditor(picked.filePaths[0])
      if (!verified) return { error: 'invalid' }
      await saveUnrealEditor(config, verified.selected)
      return { path: verified.selected, changed: true }
    } catch (error) {
      console.error('Unreal Editor settings:', error.message)
      return { error: 'failed' }
    } finally {
      editing = false
    }
  })
}
