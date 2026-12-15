// 浏览器预览用的 api 空壳（打包器里由 preload 提供）
window.api = {
  pickSb3: async () => null,
  pickIcon: async () => null,
  pickOutput: async () => null,
  openFolder: () => {},
  envCheck: async () => ({ ready: false, javaHome: false, androidSdk: false, template: true }),
  installToolchain: async () => ({ ok: false, message: '浏览器预览模式' }),
  openToolchainFolder: () => {},
  toggleDevTools: () => {},
  toggleFullscreen: () => {},
  getAddons: async () => [
    { id: 'pause', name: 'Pause button', credits: [{ name: 'Jeffalo' }, { name: 'GarboMuffin' }], description: 'Adds a pause button' },
    { id: 'fullscreen', name: 'Enhanced full screen', credits: [{ name: 'lisa_wolfgang' }], description: 'Better fullscreen' },
    { id: 'vol-slider', name: 'Project volume slider', credits: [{ name: 'samq64' }], description: 'Volume slider' },
    { id: 'gamepad', name: 'Gamepad support', credits: [{ name: 'GarboMuffin' }], description: 'Gamepad' },
    { id: 'mute-project', name: 'Muted project player mode', credits: [{ name: 'TheColaber' }], description: 'Muted' },
    { id: 'remove-curved-stage-border', name: 'Remove curved stage border', credits: [{ name: 'Tacodiva' }], description: 'Straight border' }
  ],
  build: async () => ({ ok: false, message: '浏览器预览模式不能打包' }),
  onLog: () => {},
  onStage: () => {},
  onDone: () => {},
  onToolchainStage: () => {},
  onToolchainProgress: () => {},
  onToolchainDone: () => {}
};

// 预览时让 setup 面板可见，方便看样式
window.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    const p = document.getElementById('setupPanel');
    if (p) p.hidden = false;
    const st = document.getElementById('stage');
    if (st) st.textContent = '需要准备构建环境';
  }, 100);
});