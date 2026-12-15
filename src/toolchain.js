/**
 * 构建环境管理：定位 / 自动下载 JDK、Android SDK 和 Gradle。
 *
 * 目录布局：
 *   toolchain/jdk/          JDK 17（微软 OpenJDK，反代的 Adoptium 在国内不可靠）
 *   toolchain/sdk/          Android SDK（cmdline-tools + platforms + build-tools）
 *   toolchain/gradle-home/  GRADLE_USER_HOME，缓存 Gradle 分发和依赖
 *
 * 优先复用已经装好的环境（toolchain 目录、或环境变量指向的），找不到才下载。
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const { spawn } = require('child_process');

// 微软的 OpenJDK 17 下载地址（aka.ms 会 302 到具体版本），国内可达
const JDK_URL = 'https://aka.ms/download-jdk/microsoft-jdk-17-windows-x64.zip';
const SDK_ZIP_URL =
  'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip';
const GRADLE_MIRROR = 'https://mirrors.cloud.tencent.com/gradle/gradle-8.9-bin.zip';
const GRADLE_VERSION = '8.9';

const SDK_PACKAGES = ['platform-tools', 'platforms;android-34', 'build-tools;34.0.0'];

const MAX_RETRIES = 4;

/**
 * 单次下载尝试，支持从已有文件的末尾续传。
 * @param {string} url
 * @param {string} dest
 * @param {(received: number, total: number) => void} [onProgress]
 * @param {number} redirects
 */
const downloadOnce = (url, dest, onProgress, redirects = 0) =>
  new Promise((resolve, reject) => {
    if (redirects > 8) {
      reject(new Error('重定向次数过多: ' + url));
      return;
    }
    const existing = fs.existsSync(dest) ? fs.statSync(dest).size : 0;
    const headers = { 'User-Agent': 'sb3-2-apk-builder' };
    if (existing > 0) {
      headers.Range = 'bytes=' + existing + '-';
    }

    const request = https.get(url, { headers }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        downloadOnce(res.headers.location, dest, onProgress, redirects + 1).then(resolve, reject);
        return;
      }
      // 206 表示续传成功；200 表示服务端忽略了 Range，需要从头写
      if (res.statusCode !== 200 && res.statusCode !== 206) {
        res.resume();
        reject(new Error(`下载失败 HTTP ${res.statusCode}: ${url}`));
        return;
      }

      const total = (Number(res.headers['content-length']) || 0) + (res.statusCode === 206 ? existing : 0);
      let received = res.statusCode === 206 ? existing : 0;
      const file = fs.createWriteStream(dest, { flags: res.statusCode === 206 ? 'a' : 'w' });

      res.on('data', (chunk) => {
        received += chunk.length;
        if (onProgress) onProgress(received, total);
      });
      res.pipe(file);
      file.on('finish', () => file.close(() => resolve(dest)));
      file.on('error', reject);
      res.on('error', reject);
    });

    request.on('error', reject);
    request.setTimeout(60000, () => {
      request.destroy(new Error('下载超时'));
    });
  });

/**
 * 带重试的下载：连接被重置等瞬时错误会自动续传重试。
 * @param {string} url
 * @param {string} dest
 * @param {(received: number, total: number) => void} [onProgress]
 * @param {(attempt: number, error: Error) => void} [onRetry]
 */
const download = async (url, dest, onProgress, onRetry) => {
  let lastError = null;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      await downloadOnce(url, dest, onProgress);
      return dest;
    } catch (error) {
      lastError = error;
      if (onRetry) onRetry(attempt, error);
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
    }
  }
  // 全部失败后清掉半截文件，避免下次误把它当已完成
  fs.rmSync(dest, { force: true });
  throw new Error(`下载失败（已重试 ${MAX_RETRIES} 次）: ${lastError && lastError.message}`);
};

/** 用解压工具把 zip 解开（Windows 自带 bsdtar，够用） */
const unzip = (zipPath, destDir) =>
  new Promise((resolve, reject) => {
    fs.mkdirSync(destDir, { recursive: true });
    const child = spawn('tar', ['-xf', zipPath, '-C', destDir], { windowsHide: true });
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error('解压失败，退出码 ' + code))));
    child.on('error', reject);
  });

const firstDir = (dir) => {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory());
  return entries.length ? path.join(dir, entries[0].name) : null;
};

/**
 * @typedef {object} Toolchain
 * @property {string} jdk      JDK 根目录（含 bin/javac.exe）
 * @property {string} sdk      Android SDK 根目录（含 platforms/android-34）
 * @property {string} gradleHome GRADLE_USER_HOME
 * @property {string} template Android 工程模板
 * @property {string} workDir  构建工作目录
 */

/**
 * 检查一套候选路径是否完整可用
 * @returns {{jdk: boolean, sdk: boolean, gradle: boolean}}
 */
const checkToolchain = ({ jdk, sdk, gradleHome }) => ({
  jdk: !!jdk && fs.existsSync(path.join(jdk, 'bin', 'javac.exe')),
  sdk: !!sdk && fs.existsSync(path.join(sdk, 'platforms', 'android-34', 'android.jar')),
  gradle: !!gradleHome && fs.existsSync(gradleHome)
});

/**
 * 依次尝试：应用数据目录（本程序下载的） > 环境变量（用户自己装的）
 * 本程序下载的那套优先，因为版本确定，不会因为用户环境里的旧 SDK 出问题。
 * @returns {Toolchain|null} 完全可用的那一套，否则 null
 */
const detectToolchain = ({ baseDir, template, workDir }) => {
  const candidates = [
    {
      jdk: path.join(baseDir, 'jdk'),
      sdk: path.join(baseDir, 'sdk'),
      gradleHome: path.join(baseDir, 'gradle-home')
    },
    {
      jdk: process.env.JAVA_HOME,
      sdk: process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT,
      gradleHome: path.join(baseDir, 'gradle-home')
    }
  ];

  for (const candidate of candidates) {
    const state = checkToolchain(candidate);
    if (state.jdk && state.sdk) {
      return { ...candidate, template, workDir };
    }
  }
  return null;
};

/**
 * 下载并安装整套工具链。
 * @param {object} options
 * @param {string} options.baseDir 安装根目录
 * @param {(stage: string, detail?: string) => void} options.onStage 阶段回调
 * @param {(received: number, total: number) => void} [options.onProgress]
 */
const installToolchain = async ({ baseDir, template, workDir, onStage, onProgress }) => {
  fs.mkdirSync(baseDir, { recursive: true });
  const tmp = path.join(baseDir, '_download');
  fs.mkdirSync(tmp, { recursive: true });

  // ── JDK ──
  let jdkDir = path.join(baseDir, 'jdk');
  if (!fs.existsSync(path.join(jdkDir, 'bin', 'javac.exe'))) {
    const jdkZip = path.join(tmp, 'jdk.zip');
    onStage('下载 JDK 17', '约 180 MB');
    await download(JDK_URL, jdkZip, onProgress, (attempt, error) =>
      onStage('下载 JDK 17（重试 ' + attempt + '）', error.message)
    );
    onStage('解压 JDK');
    const jdkUnpack = path.join(tmp, 'jdk-unpacked');
    fs.rmSync(jdkUnpack, { recursive: true, force: true });
    await unzip(jdkZip, jdkUnpack);
    // 解压出来的目录名带版本号，统一成 baseDir/jdk
    const extracted = firstDir(jdkUnpack);
    if (!extracted || !fs.existsSync(path.join(extracted, 'bin', 'javac.exe'))) {
      throw new Error('JDK 解压结果不符合预期');
    }
    fs.rmSync(jdkDir, { recursive: true, force: true });
    fs.renameSync(extracted, jdkDir);
    fs.rmSync(jdkUnpack, { recursive: true, force: true });
    fs.rmSync(jdkZip, { force: true });
  }

  // ── Android SDK ──
  const sdkDir = path.join(baseDir, 'sdk');
  if (!fs.existsSync(path.join(sdkDir, 'platforms', 'android-34', 'android.jar'))) {
    onStage('下载 Android SDK 命令行工具', '约 150 MB');
    const toolsZip = path.join(tmp, 'cmdline-tools.zip');
    await download(SDK_ZIP_URL, toolsZip, onProgress, (attempt, error) =>
      onStage('下载 Android SDK（重试 ' + attempt + '）', error.message)
    );

    onStage('解压 Android SDK');
    const unpacked = path.join(tmp, 'sdk-unpacked');
    fs.rmSync(unpacked, { recursive: true, force: true });
    await unzip(toolsZip, unpacked);
    const cmdline = path.join(unpacked, 'cmdline-tools');
    fs.mkdirSync(path.join(sdkDir, 'cmdline-tools'), { recursive: true });
    fs.rmSync(path.join(sdkDir, 'cmdline-tools', 'latest'), { recursive: true, force: true });
    fs.renameSync(cmdline, path.join(sdkDir, 'cmdline-tools', 'latest'));
    fs.rmSync(unpacked, { recursive: true, force: true });
    fs.rmSync(toolsZip, { force: true });

    onStage('安装 SDK 组件');
    const sdkmanager = path.join(sdkDir, 'cmdline-tools', 'latest', 'bin', 'sdkmanager.bat');
    const sdkEnv = { ...process.env, JAVA_HOME: jdkDir };

    // sdkmanager 安装前会逐个询问是否接受许可证，没有人喂 'y' 就全跳过并返回 0，
    // 所以先单独跑一遍 --licenses 把许可全部接受。
    await new Promise((resolve, reject) => {
      const child = spawn(
        'cmd.exe',
        ['/c', sdkmanager, '--sdk_root=' + sdkDir, '--licenses'],
        { windowsHide: true, env: sdkEnv, stdio: ['pipe', 'ignore', 'ignore'] }
      );
      child.stdin.write('y\r\n'.repeat(80));
      child.stdin.end();
      child.on('close', () => resolve());
      child.on('error', reject);
    });

    onStage('安装 SDK 组件');
    await new Promise((resolve, reject) => {
      const child = spawn(
        'cmd.exe',
        ['/c', sdkmanager, '--sdk_root=' + sdkDir, ...SDK_PACKAGES],
        { windowsHide: true, env: sdkEnv, stdio: ['pipe', 'ignore', 'ignore'] }
      );
      // 万一还有漏网的许可询问，继续喂 'y'
      child.stdin.write('y\r\n'.repeat(80));
      child.stdin.end();
      child.on('close', (code) => {
        const ok = fs.existsSync(path.join(sdkDir, 'platforms', 'android-34', 'android.jar'));
        if (ok) {
          resolve();
        } else {
          reject(new Error('SDK 组件安装失败（sdkmanager 退出码 ' + code + '）'));
        }
      });
      child.on('error', reject);
    });
  }

  // ── Gradle 缓存目录 ──
  const gradleHome = path.join(baseDir, 'gradle-home');
  fs.mkdirSync(gradleHome, { recursive: true });
  fs.rmSync(tmp, { recursive: true, force: true });

  onStage('环境就绪');
  return { jdk: jdkDir, sdk: sdkDir, gradleHome, template, workDir };
};

module.exports = {
  GRADLE_VERSION,
  GRADLE_MIRROR,
  checkToolchain,
  detectToolchain,
  installToolchain,
  download
};
