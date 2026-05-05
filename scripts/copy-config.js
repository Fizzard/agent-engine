/**
 * 构建后脚本：将 config/ 目录复制到 dist-electron/config/
 */
const { copyFileSync, mkdirSync, existsSync, readdirSync, statSync } = require('fs')
const path = require('path')

const src = path.join(__dirname, '..', 'config')
const dest = path.join(__dirname, '..', 'dist-electron', 'config')

function copyDir(srcDir, destDir) {
  mkdirSync(destDir, { recursive: true })
  for (const entry of readdirSync(srcDir)) {
    const srcPath = path.join(srcDir, entry)
    const destPath = path.join(destDir, entry)
    if (statSync(srcPath).isDirectory()) {
      copyDir(srcPath, destPath)
    } else {
      copyFileSync(srcPath, destPath)
    }
  }
}

if (existsSync(src)) {
  copyDir(src, dest)
  console.log('[copy-config] config/ -> dist-electron/config/')
} else {
  console.warn('[copy-config] config/ 目录不存在，跳过')
}
