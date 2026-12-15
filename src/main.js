const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const toolchain = require('./toolchain');

/**
 * 工具链和构建目录的落点。
 * 优先用程序所在目录旁边的 data 目录（便携友好）；安装到 Program Files 这类
 * 没写权限的位置时退回用户数据目录。
 */
const TOOLCHAIN_DIR_NAME = 'TW-SB3-2-APK-Buider';

const resolveWritableBase = () => {
  // 便携版 / 绿色版：exe 所在目录
  const appDir = path.dirname(app.getPath('exe'));
  try {
    fs.mkdirSync(appDir, { recursive: true });
    fs.accessSync(appDir, fs.constants.W_OK);
    return appDir;
  } catch (error) {
    // 没有写权限，用用户数据目录
    return app.getPath('userData');
  }
};

/** 构建环境相关的路径（工具链本身可能是自动下载的） */
const PATHS = {
  // 打包后 template 通过 extraResources 放到 resources/template（在 asar 外面，
  // 因为 Gradle 需要真实文件路径，不能从 asar 里读）。
  template: app.isPackaged
    ? path.join(process.resourcesPath, 'template')
    : path.join(__dirname, '..', 'template'),
  workDir: path.join(resolveWritableBase(), TOOLCHAIN_DIR_NAME, 'build'),
  // 自动下载的工具链和程序放在一起，方便查看和迁移
  toolchainRoot: path.join(resolveWritableBase(), TOOLCHAIN_DIR_NAME, 'toolchain')
};

/** 已解析的工具链（首次构建或环境检查时确定） */
let resolvedToolchain = null;

let win = null;
let currentBuild = null;

const createWindow = () => {
  win = new BrowserWindow({
    width: 900,
    height: 680,
    minWidth: 760,
    minHeight: 560,
    backgroundColor: '#e5f0ff',
    autoHideMenuBar: true,
    title: 'Turbowarp-SB3-2-APK-Buider-By-REDRED-15',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
};

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());

const send = (channel, payload) => {
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
};

const log = (line) => send('build:log', line);

const run = (command, args, options) => new Promise((resolve) => {
  const child = spawn(command, args, {
    ...options,
    env: options.env,
    windowsHide: true
  });
  child.stdout.on('data', (buf) => log(buf.toString().replace(/\r?\n/g, '\n').trimEnd()));
  child.stderr.on('data', (buf) => log(buf.toString().replace(/\r?\n/g, '\n').trimEnd()));
  child.on('close', (code) => resolve(code));
  child.on('error', (err) => {
    log('启动失败: ' + err.message);
    resolve(-1);
  });
  return child;
});

/** 清空并准备一个干净的构建目录 */
const prepareWorkDir = (workDir, templateDir) => {
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(workDir, { recursive: true });
  fs.cpSync(templateDir, workDir, {
    recursive: true,
    filter: (src) => {
      const name = path.basename(src);
      // 不复制上次的构建产物和 gradle 缓存
      return name !== 'build' && name !== '.gradle';
    }
  });
};

/** 把用户设置写进工程 */
const applyCustomization = (workDir, options) => {
  const assetsEmbed = path.join(workDir, 'app', 'src', 'main', 'assets', 'embed');
  fs.mkdirSync(assetsEmbed, { recursive: true });
  fs.copyFileSync(options.sb3Path, path.join(assetsEmbed, 'project.sb3'));
  log('已写入作品: ' + path.basename(options.sb3Path) + ' (' + Math.round(fs.statSync(options.sb3Path).size / 1024) + ' KB)');

  const stringsPath = path.join(workDir, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
  const safeName = String(options.appName || 'App')
    .replace(/[<>&"']/g, '')
    .slice(0, 30);
  fs.writeFileSync(stringsPath, `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${safeName}</string>
</resources>
`, 'utf8');
  log('应用名: ' + safeName);

  // 舞台尺寸 + 插件开关 -> 写进 MainActivity 的播放参数常量
  const embedOptions = buildEmbedOptions(options);
  log('播放参数: ' + embedOptions);
  const javaDir = path.join(workDir, 'app', 'src', 'main', 'java', 'com', 'ink', 'apkbuilder');
  const activityPath = path.join(javaDir, 'MainActivity.java');
  let activity = fs.readFileSync(activityPath, 'utf8');
  activity = activity.replace(/PLAYER_OPTIONS = ".*";/, 'PLAYER_OPTIONS = "' + embedOptions + '";');
  fs.writeFileSync(activityPath, activity, 'utf8');

  if (options.iconPath) {
    try {
      const size = require('./icon').applyLauncherIcon(workDir, options.iconPath);
      log(`图标: ${path.basename(options.iconPath)} (${size.width}×${size.height})`);
    } catch (error) {
      log('图标处理失败，改用默认图标: ' + error.message);
    }
  }
};

/**
 * 拼出挂到 embed.html 上的查询串。
 * - size: 舞台尺寸，写作 宽x高，范围会被夹到 1..4096
 * - addons: 逗号分隔的插件 id；参数必须存在才会启用插件系统，因此即便为空也要带上
 */
const buildEmbedOptions = (options) => {
  const params = [];
  const size = options.stageSize || { width: 480, height: 360 };
  const clamp = (n) => Math.max(1, Math.min(4096, Math.round(Number(n) || 0)));
  params.push('size=' + clamp(size.width) + 'x' + clamp(size.height));

  const addons = Array.isArray(options.addons) ? options.addons.filter(Boolean) : [];
  params.push('addons=' + addons.join(','));

  return params.join('&');
};

ipcMain.handle('pick-sb3', async () => {
  const result = await dialog.showOpenDialog(win, {
    title: '选择 Scratch 作品',
    filters: [{ name: 'Scratch 项目', extensions: ['sb3'] }],
    properties: ['openFile']
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('pick-icon', async () => {
  const result = await dialog.showOpenDialog(win, {
    title: '选择图标',
    filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg'] }],
    properties: ['openFile']
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('pick-output', async () => {
  const result = await dialog.showOpenDialog(win, {
    title: '选择输出目录',    properties: ['openDirectory', 'createDirectory']
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('window:toggle-devtools', async (event) => {
  const target = BrowserWindow.fromWebContents(event.sender);
  if (target) target.webContents.toggleDevTools();
});

ipcMain.handle('window:toggle-fullscreen', async (event) => {
  const target = BrowserWindow.fromWebContents(event.sender);
  if (target) target.setFullScreen(!target.isFullScreen());
});
ipcMain.handle('open-folder', async (_event, folder) => {
  if (folder && fs.existsSync(folder)) {
    shell.openPath(folder);
  }
});

ipcMain.handle('env-check', async () => {
  const found = toolchain.detectToolchain({
    baseDir: PATHS.toolchainRoot,
    template: PATHS.template,
    workDir: PATHS.workDir
  });
  resolvedToolchain = found;
  return {
    ready: !!found,
    javaHome: !!found,
    androidSdk: !!found,
    template: fs.existsSync(path.join(PATHS.template, 'gradlew.bat')),
    toolchainRoot: PATHS.toolchainRoot
  };
});

ipcMain.handle('install-toolchain', async () => {
  if (resolvedToolchain) {
    return { ok: true, reused: true };
  }
  try {
    const installed = await toolchain.installToolchain({
      baseDir: PATHS.toolchainRoot,
      template: PATHS.template,
      workDir: PATHS.workDir,
      onStage: (stage, detail) => send('toolchain:stage', { stage, detail }),
      onProgress: (received, total) =>
        send('toolchain:progress', { received, total })
    });
    resolvedToolchain = installed;
    send('toolchain:done', { ok: true });
    return { ok: true };
  } catch (error) {
    log('工具链安装失败: ' + (error && error.stack ? error.stack : String(error)));
    send('toolchain:done', { ok: false, message: String(error) });
    return { ok: false, message: String(error) };
  }
});

ipcMain.handle('open-toolchain-folder', async () => {
  fs.mkdirSync(PATHS.toolchainRoot, { recursive: true });
  shell.openPath(PATHS.toolchainRoot);
});

/** 取可用的工具链；没有就返回 null，由界面提示安装 */
const getBuildEnv = () => resolvedToolchain;

ipcMain.handle('get-addons', async () => {
  try {
    const file = app.isPackaged
      ? path.join(process.resourcesPath, 'data', 'addons.json')
      : path.join(__dirname, '..', 'data', 'addons.json');
    const all = JSON.parse(fs.readFileSync(file, 'utf8'));
    // embed 里能生效的只有非 editorOnly 的
    return all.filter((addon) => !addon.editorOnly);
  } catch (error) {
    log('读取插件清单失败: ' + error.message);
    return [];
  }
});

ipcMain.handle('build', async (_event, options) => {
  if (currentBuild) {
    return { ok: false, message: '已有构建在进行中' };
  }
  currentBuild = true;

  try {
    let env = getBuildEnv();
    if (!env) {
      // 构建前兜底：环境还没准备好就自动装一次
      send('build:stage', '准备构建环境（首次需要下载）');
      const firstBuild = await toolchain.installToolchain({
        baseDir: PATHS.toolchainRoot,
        template: PATHS.template,
        workDir: PATHS.workDir,
        onStage: (stage, detail) => send('toolchain:stage', { stage, detail }),
        onProgress: (received, total) => send('toolchain:progress', { received, total })
      });
      resolvedToolchain = firstBuild;
      env = firstBuild;
    }
    const outDir = options.outputDir || path.dirname(options.sb3Path);
    const stamp = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14);
    const workDir = path.join(env.workDir, stamp);

    send('build:stage', '准备构建目录');
    prepareWorkDir(workDir, env.template);

    send('build:stage', '写入作品和配置');
    applyCustomization(workDir, options);

    send('build:stage', '启动 Gradle');
    const gradleEnv = {
      ...process.env,
      JAVA_HOME: env.jdk,
      ANDROID_HOME: env.sdk,
      ANDROID_SDK_ROOT: env.sdk,
      GRADLE_USER_HOME: env.gradleHome
    };
    const localProps = path.join(workDir, 'local.properties');
    fs.writeFileSync(localProps, 'sdk.dir=' + env.sdk.replace(/\\/g, '\\\\') + '\n', 'utf8');

    // .bat 不能直接 spawn（Node 20+ 抛 EINVAL），要走 cmd.exe /c
    const code = await run(
      'cmd.exe',
      ['/c', path.join(workDir, 'gradlew.bat'), 'assembleDebug', '--no-daemon', '--console=plain'],
      { cwd: workDir, env: gradleEnv }
    );

    const apkSource = path.join(workDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
    if (code !== 0 || !fs.existsSync(apkSource)) {
      send('build:done', { ok: false, message: 'Gradle 返回 ' + code + '，未生成 apk' });
      return { ok: false, message: 'Gradle 返回 ' + code };
    }

    const safeName = String(options.appName || 'app').replace(/[\\/:*?"<>|]/g, '_');
    const apkTarget = path.join(outDir, safeName + '.apk');
    send('build:stage', '复制 apk');
    fs.copyFileSync(apkSource, apkTarget);

    const sizeMb = (fs.statSync(apkTarget).size / 1024 / 1024).toFixed(1);
    send('build:done', { ok: true, apkPath: apkTarget, size: sizeMb, outDir });
    return { ok: true, apkPath: apkTarget, size: sizeMb, outDir };
  } catch (error) {
    log('构建异常: ' + (error && error.stack ? error.stack : String(error)));
    send('build:done', { ok: false, message: String(error) });
    return { ok: false, message: String(error) };
  } finally {
    currentBuild = null;
  }
});
