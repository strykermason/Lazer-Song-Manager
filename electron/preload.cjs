const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lsmDesktop', {
  isElectron: true,
  platform: process.platform,
  autoPullOsu: (customPath) => ipcRenderer.invoke('lsm:auto-pull', customPath),
  pickOsuFolder: (initialPath) => ipcRenderer.invoke('lsm:pick-folder', initialPath),
  pickRealmFile: (initialPath) => ipcRenderer.invoke('lsm:pick-realm', initialPath),
  openOsuFolder: (folderPath) => ipcRenderer.invoke('lsm:open-osu-folder', folderPath),
  openExternal: (url) => ipcRenderer.invoke('lsm:open-external', url),
  checkForUpdate: () => ipcRenderer.invoke('lsm:check-update'),
  installUpdate: (downloadUrl, fileName) => ipcRenderer.invoke('lsm:install-update', downloadUrl, fileName),
});
