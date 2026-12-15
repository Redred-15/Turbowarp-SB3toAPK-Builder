// 验证用：在一个临时目录跑一次完整的工具链自动安装（离线检查流程，不真的下载）。
// 只测试「检测」和「路径推断」，下载部分靠界面实测。
const path = require('path');
const fs = require('fs');
const os = require('os');
const toolchain = require('../src/toolchain');

const tmp = path.join(os.tmpdir(), 'tw-toolchain-test');
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });

console.log('=== 空目录检测（应当返回 null）===');
console.log('result:', toolchain.detectToolchain({
  baseDir: tmp,
  template: 'X:\\template',
  workDir: tmp
}));

console.log('=== 伪造一套完整环境再检测 ===');
fs.mkdirSync(path.join(tmp, 'jdk', 'bin'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'jdk', 'bin', 'javac.exe'), '');
fs.mkdirSync(path.join(tmp, 'sdk', 'platforms', 'android-34'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'sdk', 'platforms', 'android-34', 'android.jar'), '');
fs.mkdirSync(path.join(tmp, 'gradle-home'), { recursive: true });

const found = toolchain.detectToolchain({
  baseDir: tmp,
  template: 'X:\\template',
  workDir: tmp
});
console.log('result:', found ? JSON.stringify(found, null, 2) : 'null');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('测试完成');
