import { createRequire } from 'node:module'
import { app, dialog, ipcMain } from 'electron'
import { applicationId, installedForUpdates, nsisGuid } from './install-identity.mjs'
import { updateController } from './controller.mjs'

const require = createRequire(import.meta.url)
const repository = { provider: 'github', owner: 'iia3uk', repo: 'AI-Native-Game-Asset-Management-System', private: false }

function confirmation(kind, { version, size }, language) {
  const download = kind === 'download'
  const mb = Math.ceil(size / 1024 ** 2)
  if (language === 'en') return download ? {
    message: `Asset Viewer ${version} is available`,
    detail: `Download from GitHub Releases. The full installer is up to ${mb} MiB.`,
    buttons: ['Download', 'Later'],
  } : {
    message: `Asset Viewer ${version} is ready to install`,
    detail: 'The application will restart to apply the update.',
    buttons: ['Restart and install', 'Later'],
  }
  return download ? {
    message: `Доступен Asset Viewer ${version}`,
    detail: `Загрузка с GitHub Releases. Полный установщик занимает до ${mb} МиБ.`,
    buttons: ['Скачать', 'Позже'],
  } : {
    message: `Asset Viewer ${version} готов к установке`,
    detail: 'Приложение перезапустится, чтобы применить обновление.',
    buttons: ['Перезапустить и установить', 'Позже'],
  }
}

export function bindWindowsUpdates({ window, origin, stopServer, automatic }) {
  const version = app.getVersion()
  const updater = installedForUpdates({ platform: process.platform, packaged: app.isPackaged,
    executable: process.execPath, env: process.env, product: app.getName(),
    guid: nsisGuid(applicationId) }).then(enabled => {
    if (!enabled) return null
    const { autoUpdater } = require('electron-updater')
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.allowPrerelease = true
    autoUpdater.allowDowngrade = false
    autoUpdater.disableWebInstaller = true
    autoUpdater.setFeedURL(repository)
    autoUpdater.on('download-progress', progress => {
      if (!window.isDestroyed() && Number.isFinite(progress.percent)) {
        window.setProgressBar(Math.max(0, Math.min(1, progress.percent / 100)))
      }
    })
    for (const event of ['update-downloaded', 'error']) autoUpdater.on(event, () => {
      if (!window.isDestroyed()) window.setProgressBar(-1)
    })
    return updateController({
      updater: autoUpdater, version,
      confirm: async (kind, update, language) => {
        if (window.isDestroyed()) return false
        const { response } = await dialog.showMessageBox(window, { type: 'info', title: 'Asset Viewer',
          ...confirmation(kind, update, language), defaultId: 1, cancelId: 1 })
        return response === 0
      },
      install: async () => {
        await stopServer()
        autoUpdater.quitAndInstall(true, true)
      },
      reportError: error => console.error('Windows update:', error.code ?? error.message),
    })
  }).catch(error => {
    console.error('Windows update initialization:', error.message)
    return null
  })
  let language = 'ru'
  ipcMain.handle('asset-viewer:updates', async (event, action, locale) => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame ||
        !event.senderFrame?.url.startsWith(origin + '/') || !['status', 'check', 'locale'].includes(action)) return null
    language = locale === 'en' ? 'en' : 'ru'
    if (action === 'locale') return null
    const check = await updater
    return { enabled: Boolean(check), version, ...(action === 'check' && check && { state: await check(language) }) }
  })
  if (automatic) {
    const timer = setTimeout(async () => {
      const check = await updater
      if (check && !window.isDestroyed()) await check(language)
    }, 5000)
    timer.unref()
    window.once('closed', () => clearTimeout(timer))
  }
}
