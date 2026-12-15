/**
 * 把用户选的图片处理成 Android 启动图标。
 *
 * Android 需要按屏幕密度提供多份 mipmap PNG：
 *   mipmap-mdpi    48
 *   mipmap-hdpi    72
 *   mipmap-xhdpi   96
 *   mipmap-xxhdpi  144
 *   mipmap-xxxhdpi 192
 *
 * 同时必须删掉 mipmap-anydpi-v26/ic_launcher.xml（自适应图标）和默认的矢量前景，
 * 否则资源解析会优先用它们，用户选的图就不生效。
 *
 * 缩放用 Electron 的 nativeImage，不需要额外依赖。
 */
const fs = require('fs');
const path = require('path');
const { nativeImage } = require('electron');

const DENSITIES = [
  ['mipmap-mdpi', 48],
  ['mipmap-hdpi', 72],
  ['mipmap-xhdpi', 96],
  ['mipmap-xxhdpi', 144],
  ['mipmap-xxxhdpi', 192]
];

/**
 * 居中裁成正方形再缩放到指定尺寸
 * @param {Electron.NativeImage} image
 * @param {number} size
 */
const toSquarePng = (image, size) => {
  const { width, height } = image.getSize();
  const side = Math.min(width, height);
  const cropped = image.crop({
    x: Math.floor((width - side) / 2),
    y: Math.floor((height - side) / 2),
    width: side,
    height: side
  });
  return cropped.resize({ width: size, height: size, quality: 'best' }).toPNG();
};

/**
 * 生成各密度图标并清理冲突的自适应图标定义
 * @param {string} workDir 构建工作目录（工程根）
 * @param {string} iconPath 用户提供的图片
 * @returns {{width: number, height: number}}
 */
const applyLauncherIcon = (workDir, iconPath) => {
  const image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) {
    throw new Error('无法读取图标文件: ' + iconPath);
  }

  const resDir = path.join(workDir, 'app', 'src', 'main', 'res');

  // 删掉自适应图标（会让系统忽略下面的位图）
  fs.rmSync(path.join(resDir, 'mipmap-anydpi-v26'), { recursive: true, force: true });
  // 删掉默认矢量前景，避免和位图重名
  fs.rmSync(path.join(resDir, 'drawable', 'ic_launcher_foreground.xml'), { force: true });

  for (const [folder, size] of DENSITIES) {
    const dir = path.join(resDir, folder);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), toSquarePng(image, size));
  }

  return image.getSize();
};

module.exports = {
  DENSITIES,
  applyLauncherIcon
};
