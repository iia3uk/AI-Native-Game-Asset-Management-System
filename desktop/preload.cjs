const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('assetViewerDesktop', {
  chooseFolder: () => ipcRenderer.invoke('asset-viewer:choose-folder'),
  cleanupSource: jobId => ipcRenderer.invoke('asset-viewer:cleanup-source', jobId),
  archiveSource: (jobId, action) => ipcRenderer.invoke('asset-viewer:archive-source', jobId, action),
  cleanupFolderRun: (id, action) => ipcRenderer.invoke('asset-viewer:cleanup-folder-run', id, action),
  selectedFilePath: file => webUtils.getPathForFile(file),
})
