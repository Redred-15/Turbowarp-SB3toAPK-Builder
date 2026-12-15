const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickSb3: () => ipcRenderer.invoke('pick-sb3'),
  pickIcon: () => ipcRenderer.invoke('pick-icon'),
  pickOutput: () => ipcRenderer.invoke('pick-output'),
  openFolder: (folder) => ipcRenderer.invoke('open-folder', folder),
  envCheck: () => ipcRenderer.invoke('env-check'),
  installToolchain: () => ipcRenderer.invoke('install-toolchain'),
  openToolchainFolder: () => ipcRenderer.invoke('open-toolchain-folder'),
  toggleDevTools: () => ipcRenderer.invoke('window:toggle-devtools'),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
  getAddons: () => ipcRenderer.invoke('get-addons'),
  build: (options) => ipcRenderer.invoke('build', options),
  onLog: (handler) => ipcRenderer.on('build:log', (_e, line) => handler(line)),
  onStage: (handler) => ipcRenderer.on('build:stage', (_e, stage) => handler(stage)),
  onDone: (handler) => ipcRenderer.on('build:done', (_e, result) => handler(result)),
  onToolchainStage: (handler) => ipcRenderer.on('toolchain:stage', (_e, payload) => handler(payload)),
  onToolchainProgress: (handler) => ipcRenderer.on('toolchain:progress', (_e, payload) => handler(payload)),
  onToolchainDone: (handler) => ipcRenderer.on('toolchain:done', (_e, payload) => handler(payload))
});
