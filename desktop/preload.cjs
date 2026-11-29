const { contextBridge, ipcRenderer, webUtils } = require('electron')

let language = 'ru'

contextBridge.exposeInMainWorld('assetViewerDesktop', {
  setLanguage: value => {
    language = value === 'en' ? 'en' : 'ru'
    if (process.platform === 'win32') void ipcRenderer.invoke('asset-viewer:updates', 'locale', language).catch(() => {})
  },
  chooseFolder: () => ipcRenderer.invoke('asset-viewer:choose-folder', language),
  revealDefoldExtension: () => ipcRenderer.invoke('asset-viewer:reveal-defold-extension'),
  defoldBuilders: action => ipcRenderer.invoke('asset-viewer:defold-builders', action, language),
  ...(process.platform === 'win32' && {
    unrealEditor: action => ipcRenderer.invoke('asset-viewer:unreal-editor', action, language),
    updates: action => ipcRenderer.invoke('asset-viewer:updates', action === 'check' ? 'check' : 'status', language),
  }),
  cleanupSource: jobId => ipcRenderer.invoke('asset-viewer:cleanup-source', jobId, language),
  archiveSource: (jobId, action) => ipcRenderer.invoke('asset-viewer:archive-source', jobId, action, language),
  cleanupFolderRun: (id, action) => ipcRenderer.invoke('asset-viewer:cleanup-folder-run', id, action, language),
  cleanupHistory: (before = null) => ipcRenderer.invoke('asset-viewer:cleanup-history', before),
  cleanupHistoryFiles: (id, offset = 0) => ipcRenderer.invoke('asset-viewer:cleanup-history-files', id, offset),
  selectedFilePath: file => webUtils.getPathForFile(file),
})
