const el = (id) => document.getElementById(id);

const sb3Input = el('sb3');
const appNameInput = el('appName');
const iconInput = el('icon');
const outputInput = el('output');
const buildBtn = el('build');
const openOutBtn = el('openOut');
const logEl = el('log');
const stageEl = el('stage');
const envWarn = el('envWarn');
const stagePreset = el('stagePreset');
const customSizeRow = el('customSizeRow');
const stageW = el('stageW');
const stageH = el('stageH');
const advancedCheck = el('advanced');
const addonsCard = el('addonsCard');
const addonsList = el('addonsList');

let lastOutDir = null;
let building = false;
let addonCache = null;

/* ───────────── 菜单栏 ───────────── */

const menuRoots = [...document.querySelectorAll('.menu-bar-item[data-menu]')];

const closeMenus = () => {
  for (const root of menuRoots) root.classList.remove('active');
};

const toggleMenu = (root) => {
  const wasActive = root.classList.contains('active');
  closeMenus();
  if (!wasActive) root.classList.add('active');
};

for (const root of menuRoots) {
  root.addEventListener('click', (event) => {
    // 点下拉里的条目时不要收起菜单，交给具体 action 处理
    if (event.target.closest('.menu-dropdown-item')) return;
    event.stopPropagation();
    toggleMenu(root);
  });
  root.addEventListener('mouseenter', () => {
    // 已经打开某个菜单时，滑到其他菜单直接切换（和原生菜单一致）
    if (menuRoots.some((r) => r.classList.contains('active'))) {
      closeMenus();
      root.classList.add('active');
    }
  });
}

document.addEventListener('click', closeMenus);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeMenus();
});

/* ── 菜单栏中间的作品名（模仿 TW 的项目标题框） ── */

const projectTitleEl = el('projectTitle');

/** 把当前作品的文件名显示在菜单栏中间 */
const syncProjectTitle = () => {
  const value = sb3Input.value.trim();
  if (value) {
    const name = value.split(/[\\/]/).pop();
    projectTitleEl.textContent = name;
    projectTitleEl.title = value;
    projectTitleEl.classList.add('has-project');
  } else {
    projectTitleEl.textContent = '未选择作品';
    projectTitleEl.title = '当前作品';
    projectTitleEl.classList.remove('has-project');
  }
};

/** 菜单动作，稍后在各个模块里补上实现 */
const menuActions = {
  'pick-sb3': () => el('pickSb3').click(),
  'pick-icon': () => el('pickIcon').click(),
  'pick-output': () => el('pickOutput').click(),
  'open-out': () => { if (lastOutDir) window.api.openFolder(lastOutDir); },
  'clear-log': () => { logEl.textContent = ''; },
  'reset': () => {
    sb3Input.value = '';
    syncProjectTitle();
    appNameInput.value = 'My Project';
    iconInput.value = '';
    outputInput.value = '';
    stagePreset.value = '480x360';
    customSizeRow.hidden = true;
    advancedCheck.checked = false;
    addonsCard.hidden = true;
    for (const box of addonsList.querySelectorAll('input[type=checkbox]')) box.checked = false;
    stageEl.textContent = '就绪';
  },
  'toolchain-folder': () => window.api.openToolchainFolder(),
  'quit': () => window.close(),
  'reload': () => location.reload(),
  'devtools': () => window.api.toggleDevTools(),
  'fullscreen': () => window.api.toggleFullscreen(),
  'about': () => {
    appendLog('');
    appendLog('Turbowarp-SB3-2-APK-Buider  By REDRED · 15');
    appendLog('把 Scratch 作品打包成 Android apk');
    appendLog('播放器内核：TurboWarp scratch-gui (GPL-3.0)');
    appendLog('插件署名归各原作者');
  }
};

document.addEventListener('click', (event) => {
  const item = event.target.closest('.menu-dropdown-item');
  if (!item) return;
  const action = item.dataset.action;
  closeMenus();
  const handler = menuActions[action];
  if (handler) handler();
});

// 快捷键
document.addEventListener('keydown', (event) => {
  const ctrl = event.ctrlKey || event.metaKey;
  if (ctrl && !event.shiftKey && event.key.toLowerCase() === 'o') {
    event.preventDefault();
    menuActions['pick-sb3']();
  } else if (ctrl && !event.shiftKey && event.key.toLowerCase() === 'i') {
    event.preventDefault();
    menuActions['pick-icon']();
  } else if (ctrl && event.shiftKey && event.key.toLowerCase() === 'o') {
    event.preventDefault();
    menuActions['open-out']();
  } else if (ctrl && event.key.toLowerCase() === 'r') {
    event.preventDefault();
    menuActions.reload();
  } else if (event.key === 'F12') {
    event.preventDefault();
    menuActions.devtools();
  } else if (event.key === 'F11') {
    event.preventDefault();
    menuActions.fullscreen();
  }
});

/* ───────────── 日志 ───────────── */

const appendLog = (line) => {
  if (!line) return;
  const atBottom = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 30;
  logEl.textContent += line + '\n';
  if (atBottom) logEl.scrollTop = logEl.scrollHeight;
};

/* ───────────── 文件选择 ───────────── */

el('pickSb3').addEventListener('click', async () => {
  const file = await window.api.pickSb3();
  if (!file) return;
  sb3Input.value = file;
  if (!appNameInput.value || appNameInput.value === 'My Project') {
    appNameInput.value = file.split(/[\\/]/).pop().replace(/\.sb3$/i, '');
  }
  syncProjectTitle();
});

el('pickIcon').addEventListener('click', async () => {
  const file = await window.api.pickIcon();
  if (file) iconInput.value = file;
});

el('pickOutput').addEventListener('click', async () => {
  const dir = await window.api.pickOutput();
  if (dir) outputInput.value = dir;
});

el('clearLog').addEventListener('click', () => {
  logEl.textContent = '';
});

openOutBtn.addEventListener('click', () => {
  if (lastOutDir) window.api.openFolder(lastOutDir);
});

/* ───────────── 舞台尺寸 ───────────── */

const syncCustomSizeRow = () => {
  customSizeRow.hidden = stagePreset.value !== 'custom';
};

stagePreset.addEventListener('change', syncCustomSizeRow);

const clampSize = (value, fallback) => {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(4096, n);
};

/** 读取当前选择的舞台尺寸，自定义时会被夹到 1..4096 */
const readStageSize = () => {
  if (stagePreset.value === 'custom') {
    return {
      width: clampSize(stageW.value, 480),
      height: clampSize(stageH.value, 360)
    };
  }
  const [width, height] = stagePreset.value.split('x').map(Number);
  return { width, height };
};

/* ───────────── 插件列表 ───────────── */

const renderAddons = (addons) => {
  addonsList.textContent = '';
  if (!addons.length) {
    const empty = document.createElement('div');
    empty.className = 'addons-empty';
    empty.textContent = '没有可用的插件';
    addonsList.appendChild(empty);
    return;
  }

  for (const addon of addons) {
    const label = document.createElement('label');
    label.className = 'addon-item';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = addon.id;
    checkbox.dataset.addonId = addon.id;

    const text = document.createElement('div');
    text.className = 'addon-text';

    const name = document.createElement('div');
    name.className = 'addon-name';
    name.textContent = addon.name;

    text.appendChild(name);

    const credits = (addon.credits || []).map((c) => c.name).filter(Boolean);
    if (credits.length) {
      const credit = document.createElement('div');
      credit.className = 'addon-credits';
      credit.textContent = 'by ' + credits.join(', ');
      text.appendChild(credit);
    }

    label.title = addon.description || addon.name;
    label.appendChild(checkbox);
    label.appendChild(text);
    addonsList.appendChild(label);
  }
};

const loadAddons = async () => {
  if (addonCache) return addonCache;
  addonCache = await window.api.getAddons();
  renderAddons(addonCache);
  return addonCache;
};

advancedCheck.addEventListener('change', async () => {
  addonsCard.hidden = !advancedCheck.checked;
  if (advancedCheck.checked) {
    await loadAddons();
  }
});

el('addonsNone').addEventListener('click', () => {
  for (const box of addonsList.querySelectorAll('input[type=checkbox]')) {
    box.checked = false;
  }
});

/** 只有打开高级设置时才收集插件，否则返回空数组 */
const readSelectedAddons = () => {
  if (!advancedCheck.checked) return [];
  return [...addonsList.querySelectorAll('input[type=checkbox]')]
    .filter((box) => box.checked)
    .map((box) => box.dataset.addonId);
};

/* ───────────── 构建 ───────────── */

window.api.onLog(appendLog);
window.api.onStage((stage) => {
  stageEl.textContent = stage;
  appendLog('── ' + stage + ' ──');
});

window.api.onDone((result) => {
  building = false;
  buildBtn.disabled = false;
  buildBtn.textContent = '开始打包';

  if (result.ok) {
    stageEl.textContent = '完成';
    appendLog('');
    appendLog('✔ 打包成功');
    appendLog('  文件: ' + result.apkPath);
    appendLog('  大小: ' + result.size + ' MB');
    lastOutDir = result.outDir;
    openOutBtn.disabled = false;
  } else {
    stageEl.textContent = '失败';
    appendLog('');
    appendLog('✘ 打包失败: ' + result.message);
  }
});

buildBtn.addEventListener('click', async () => {
  if (building) return;

  const sb3 = sb3Input.value.trim();
  if (!sb3) {
    stageEl.textContent = '请先选择作品文件';
    return;
  }

  const stageSize = readStageSize();
  if (stagePreset.value === 'custom' && (stageSize.width !== Number(stageW.value) || stageSize.height !== Number(stageH.value))) {
    stageW.value = stageSize.width;
    stageH.value = stageSize.height;
  }
  const addons = readSelectedAddons();

  building = true;
  buildBtn.disabled = true;
  buildBtn.textContent = '打包中…';
  logEl.textContent = '';
  stageEl.textContent = '开始';
  appendLog('作品: ' + sb3);
  appendLog('应用名: ' + appNameInput.value);
  appendLog('舞台尺寸: ' + stageSize.width + ' × ' + stageSize.height);
  appendLog('插件: ' + (advancedCheck.checked ? (addons.length ? addons.join(', ') : '（高级设置已开，但未勾选）') : '未启用（未打开高级设置）'));

  const result = await window.api.build({
    sb3Path: sb3,
    appName: appNameInput.value.trim() || 'My Project',
    iconPath: iconInput.value.trim() || null,
    outputDir: outputInput.value.trim() || null,
    stageSize,
    addons
  });

  if (!result.ok) {
    building = false;
    buildBtn.disabled = false;
    buildBtn.textContent = '开始打包';
  }
});

/* ───────────── 环境准备 ───────────── */

const setupPanel = el('setupPanel');
const setupBar = el('setupBar');
const setupBarFill = el('setupBarFill');
const installBtn = el('installEnv');

const setSetupVisible = (visible) => {
  setupPanel.hidden = !visible;
  buildBtn.disabled = visible;
};

window.api.onToolchainStage(({ stage, detail }) => {
  stageEl.textContent = stage + (detail ? ' · ' + detail : '');
  appendLog('── ' + stage + (detail ? ' (' + detail + ')' : '') + ' ──');
});

window.api.onToolchainProgress(({ received, total }) => {
  if (!total) return;
  setupBar.hidden = false;
  const percent = Math.min(100, Math.round((received / total) * 100));
  setupBarFill.style.width = percent + '%';
  stageEl.textContent = `下载中 ${percent}%（${(received / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB）`;
});

window.api.onToolchainDone((result) => {
  installBtn.disabled = false;
  installBtn.textContent = '下载并安装';
  setupBar.hidden = true;
  if (result.ok) {
    setSetupVisible(false);
    envWarn.hidden = true;
    stageEl.textContent = '环境就绪';
    appendLog('✔ 构建环境准备完成');
  } else {
    stageEl.textContent = '环境准备失败';
    appendLog('✘ ' + result.message);
  }
});

installBtn.addEventListener('click', async () => {
  installBtn.disabled = true;
  installBtn.textContent = '安装中…';
  const result = await window.api.installToolchain();
  if (!result.ok) {
    installBtn.disabled = false;
    installBtn.textContent = '重试';
  }
});

el('openToolchain').addEventListener('click', () => window.api.openToolchainFolder());

(async () => {
  try {
    const checks = await window.api.envCheck();
    if (checks.ready) {
      setSetupVisible(false);
      stageEl.textContent = '环境就绪';
    } else {
      setSetupVisible(true);
      stageEl.textContent = '需要准备构建环境';
      if (!checks.template) {
        envWarn.hidden = false;
        envWarn.textContent = '内置模板工程缺失，安装无法完成，请重新安装程序。';
      }
    }
  } catch (error) {
    appendLog('环境检查失败: ' + error.message);
  }

  syncCustomSizeRow();
})();

// 启动时同步一次标题
syncProjectTitle();
