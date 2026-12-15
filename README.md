# Turbowarp-SB3toAPK-Builder

把 `.sb3` Scratch 作品一键打包成 Android APK 的桌面工具。界面是 Electron，APP 运行时是 TurboWarp 的 `embed` 页面套在 Android WebView 里。

> 作者：Redred-15 ｜ 许可证：LGPL-2.1 ｜ 版本：1.1.0

## 特性

- 拖入 / 选择 `.sb3`，填应用名、可选图标，直接产出 APK
- 自动检测本机 JDK / Android SDK，缺了就一键下载（微软 OpenJDK 17 + Android SDK 命令行工具）
- 构建日志实时显示，支持自定义输出目录
- 内置精简版 TurboWarp embed（约 27 MB，离线可用，不需要联网）
- 模板使用**应用内本地 HTTP 服务**（`AssetHttpServer`）提供资源，避开 `file://` 下的跨域限制，也支持 `SharedArrayBuffer`

## 环境要求

**使用打包好的 exe（推荐）**

- Windows 10/11 x64
- 首次使用如果在界面里检测不到构建环境，点一下「安装工具链」，工具会下载：
  - JDK 17（约 180 MB）
  - Android SDK cmdline-tools + platform-tools + android-34 + build-tools 34.0.0（约 400 MB）
  - Gradle Wrapper 会随工程自动拉取
- 需要能访问网络（下载这些组件）

**从源码运行**

- Node.js 20+（开发时用的是 24）
- `npm install`
- `npm start`

构建 APK 时还需要 JDK 17 + Android SDK（同上）。

## 使用

1. 双击 `Turbowarp-SB3-2-APK-Buider-By-REDRED-15-x.x.x.exe`（便携版）或安装版
2. 选择你的 `.sb3` 文件
3. 填「应用名称」（可留空，默认用文件名）
4. 可选：选择应用图标
5. 点「开始打包」，等日志跑完，APK 会输出到你选的目录（默认作品所在目录）

第一次打包会比较慢（Gradle 要拉依赖），之后 20 秒左右就能出一个包。

## 它是怎么工作的

```
┌──────────── Electron 界面 ────────────┐
│  选 sb3 / 应用名 / 图标 / 输出目录      │
└───────────────┬───────────────────────┘
                ▼
┌──────────── 构建流程 (src/main.js) ────────┐
│ 1. 复制 template/ 到临时构建目录             │
│ 2. 把 sb3 放进 assets/embed/project.sb3     │
│ 3. 改 strings.xml 的 app_name                │
│ 4. 调 gradlew assembleDebug                 │
│ 5. 把 app-debug.apk 复制到输出目录           │
└───────────────────────────────────────────┘
```

APK 内部：

```
assets/embed/embed.html          ← TurboWarp embed 入口
assets/embed/project.sb3         ← 你的作品
assets/embed/js/ static/ ...     ← TurboWarp GUI 资源（27 MB）
```

启动时 `MainActivity` 起一个只监听 `127.0.0.1` 的 HTTP 服务，把 `assets/embed/` 映射出去，然后 WebView 打开
`http://127.0.0.1:<port>/embed.html?project_url=project.sb3`。

> 不用 `file://` 是因为：`file://` 页面去 fetch 其他资源会被当成跨域，TurboWarp 的 embed 会直接报 `A cross-origin error was thrown`。

## 常见问题

**Q: 界面提示环境不完整？**
点「安装工具链」，等它下载完 JDK 和 Android SDK。也可以手动装好后放在 `data/toolchain/` 下。

**Q: 打包卡住 / 很慢？**
第一次构建 Gradle 要下载依赖（几百 MB），耐心等。之后会快很多。

**Q: 打出来的 APK 装不上？**
这个 APK 用 debug 签名，能自己装，但**不能上架应用商店**。

**Q: 想换 TurboWarp 版本？**
替换 `template/app/src/main/assets/embed/` 里的内容即可（整个 `build-embed` 目录）。

## 项目结构

```
src/                Electron 主进程 + 界面
  main.js           主进程：IPC、构建流程
  toolchain.js      构建环境检测 / 下载
  icon.js           图标处理
  preload.js        预加载脚本
  renderer/         界面（HTML/CSS/JS）
template/           Android 壳工程（WebView + AssetHttpServer）
  app/src/main/
    java/com/ink/apkbuilder/  MainActivity.java, AssetHttpServer.java
    assets/embed/               TurboWarp embed + 作品
data/               addons.json（扩展列表）
scripts/            工具脚本 / 测试
preview/            界面预览（浏览器可直接看）
build/              exe 图标
```

## 开发

```powershell
npm install
npm start             # 运行界面
npm run build         # 打包 Windows exe（portable + nsis）
```

## 许可证

本项目采用 **LGPL-2.1**，见 `LICENSE`。

内嵌的 TurboWarp `scratch-gui`（`template/app/src/main/assets/embed/` 下的 `js/`、`static/`）遵循
**LGPL-3.0**，来源：https://github.com/TurboWarp/scratch-gui 。
本仓库内的 TurboWarp 代码保留其原始许可证；如果你再分发本工具或它打出来的 APK，请保留相关声明。
