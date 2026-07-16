/**
 * electron-builder afterPack 钩子。
 * 在打包阶段（生成 deb/AppImage 之前）给内置后端二进制补上可执行位，
 * 这样安装后文件本身即为 0755（属主 root、others 有 r-x），普通用户可直接执行。
 * 比"运行期 chmod"可靠：后者在 /opt 这类 root 目录下会 EPERM 失败。
 */
const fs = require('fs')
const path = require('path')

exports.default = async function afterPack(context) {
  // Windows 不需要执行位
  if (context.electronPlatformName === 'win32') return

  const backendExe = path.join(context.appOutDir, 'resources', 'backend', 'aiops-backend')
  try {
    if (fs.existsSync(backendExe)) {
      fs.chmodSync(backendExe, 0o755)
      console.log('[afterPack] chmod 0755 ->', backendExe)
    } else {
      console.warn('[afterPack] backend binary not found (skipped):', backendExe)
    }
  } catch (err) {
    console.error('[afterPack] chmod failed:', err)
  }
}
