import { dialog, ipcMain } from 'electron'
import { assertBobTarget } from '../../core/engines/defold/build-target.mjs'
import { inspectBob } from '../../core/engines/defold/bob.mjs'
import { readEditorBuilders, saveEditorBuilder } from '../../core/engines/defold/builder-preferences.mjs'
import { discoverDefold } from '../../core/engines/defold/discovery.mjs'
import { editorBobInstallation } from '../../core/engines/defold/editor-builder.mjs'

export function bindDefoldBuilderSettings({ window, origin, config }) {
  let editing = false
  ipcMain.handle('asset-viewer:defold-builders', async (event, action, language) => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame ||
        !event.senderFrame?.url.startsWith(origin + '/') || !['list', 'connect', 'clear'].includes(action)) return null
    if (action === 'list') {
      return { builders: await Promise.all((await readEditorBuilders(config)).map(async executable => ({
        executable, build: (await editorBobInstallation(executable))?.build ?? null,
      }))) }
    }
    if (editing) return null
    editing = true
    try {
      if (action === 'clear') {
        await saveEditorBuilder(config, null)
        return { saved: true }
      }
      const [first] = await discoverDefold()
      const english = language === 'en'
      const selection = await dialog.showOpenDialog(window, {
        title: english ? 'Select a trusted Defold installation' : 'Выберите доверенную установку Defold',
        buttonLabel: english ? 'Use this installation' : 'Подключить установку',
        defaultPath: first?.executable,
        properties: ['openFile'],
        ...(process.platform === 'win32' && { filters: [{ name: 'Defold', extensions: ['exe'] }] }),
      })
      if (selection.canceled) return null
      const editor = await editorBobInstallation(selection.filePaths[0])
      if (!editor) return { error: 'invalid' }
      const bob = await inspectBob(editor.jar, 'Desktop', AbortSignal.timeout(35_000), editor)
      assertBobTarget(editor.build, bob.stamp)
      await saveEditorBuilder(config, editor.executable)
      return { saved: true }
    } catch (error) {
      console.error('Defold builder settings:', error.message)
      return { error: 'failed' }
    } finally {
      editing = false
    }
  })
}
