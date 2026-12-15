// 测试新版带重试的下载（微软 JDK）
const path = require('path');
const fs = require('fs');
const { download } = require('../src/toolchain');

const dest = path.join(process.argv[2] || '.', '_test-jdk.zip');

let last = 0;
download(
  'https://aka.ms/download-jdk/microsoft-jdk-17-windows-x64.zip',
  dest,
  (received, total) => {
    const percent = total ? Math.round((received / total) * 100) : 0;
    if (percent >= last + 20) {
      console.log(`${percent}%  ${Math.round(received / 1048576)} MB`);
      last = percent;
    }
  },
  (attempt, error) => console.log(`  重试 ${attempt}: ${error.message}`)
)
  .then(() => {
    console.log('完成，大小:', Math.round(fs.statSync(dest).size / 1048576), 'MB');
    fs.rmSync(dest, { force: true });
    process.exit(0);
  })
  .catch((error) => {
    console.error('失败:', error.message);
    process.exit(1);
  });
