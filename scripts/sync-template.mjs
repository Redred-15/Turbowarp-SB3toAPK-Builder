// 一键把 apk-builder 工程里改过的源码同步到 GUI 的 template 目录。
// 用法：node scripts/sync-template.cjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const GUI = path.resolve(here, '..');
const SRC = 'D:/AndroidDev/apk-builder/app/src/main';
const TPL = path.join(GUI, 'template', 'app', 'src', 'main');

const FILES = [
  'AndroidManifest.xml',
  'res/xml/network_security_config.xml',
  'res/values/strings.xml',
  'res/values/styles.xml',
  'res/values/colors.xml',
  'res/drawable/ic_launcher_foreground.xml',
  'res/mipmap-anydpi-v26/ic_launcher.xml',
  'java/com/ink/apkbuilder/MainActivity.java',
  'java/com/ink/apkbuilder/AssetHttpServer.java'
];

let copied = 0;
for (const rel of FILES) {
  const from = path.join(SRC, rel);
  const to = path.join(TPL, rel);
  if (!fs.existsSync(from)) {
    console.warn('跳过（源文件不存在）:', rel);
    continue;
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  copied += 1;
  console.log('同步:', rel);
}

console.log(`完成，共 ${copied} 个文件`);
