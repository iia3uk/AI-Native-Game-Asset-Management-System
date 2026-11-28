const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('assetViewerDesktop', {
  chooseFolder: () => ipcRenderer.invoke('asset-viewer:choose-folder'),
  revealDefoldExtension: () => ipcRenderer.invoke('asset-viewer:reveal-defold-extension'),
  cleanupSource: jobId => ipcRenderer.invoke('asset-viewer:cleanup-source', jobId),
  archiveSource: (jobId, action) => ipcRenderer.invoke('asset-viewer:archive-source', jobId, action),
  cleanupFolderRun: (id, action) => ipcRenderer.invoke('asset-viewer:cleanup-folder-run', id, action),
  cleanupHistory: (before = null) => ipcRenderer.invoke('asset-viewer:cleanup-history', before),
  cleanupHistoryFiles: (id, offset = 0) => ipcRenderer.invoke('asset-viewer:cleanup-history-files', id, offset),
  selectedFilePath: file => webUtils.getPathForFile(file),
})
