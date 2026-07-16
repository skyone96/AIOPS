import { app, BrowserWindow, ipcMain, shell, Notification } from 'electron'
import { createRequire } from 'module'
import { fileURLToPath } from 'url'
import path from 'path'
import { spawn, ChildProcess } from 'child_process'
import os from 'os'

const require = createRequire(import.meta.url)
const __dirname = path.dirname(fileURLToPath(import.meta.url))

// electron-store for local settings
let Store: any
try {
  Store = require('electron-store')
} catch {
  Store = null
}

const store = Store ? new Store({ name: 'aiops-config' }) : null

let mainWindow: BrowserWindow | null = null
let backendProcess: ChildProcess | null = null
let BACKEND_PORT = 18765   // 实际端口由后端 stdout 决定，初始值仅作默认

// ── backend process ─────────────────────────────────────────────────────────
function startBackend(): Promise<void> {
  return new Promise((resolve) => {
    const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged
    let cmd: string
    let args: string[]
    let cwd: string

    if (isDev) {
      // 开发模式：使用 python 直接运行 run.py
      let pythonCmd = os.platform() === 'win32' ? 'python' : 'python3'
      cwd = path.join(__dirname, '../../backend')
      const fs = require('fs')
      const venvPython = os.platform() === 'win32' 
        ? path.join(__dirname, '../../.venv/Scripts/python.exe') 
        : path.join(__dirname, '../../.venv/bin/python')
      if (fs.existsSync(venvPython)) {
        pythonCmd = venvPython
      }
      cmd = pythonCmd
      args = [
        path.join(cwd, 'run.py'),
        '--host', '127.0.0.1',
        '--port', String(BACKEND_PORT),
      ]
    } else {
      // 生产模式：运行 PyInstaller 打包的独立可执行文件
      cwd = path.join(process.resourcesPath, 'backend')
      const exeName = os.platform() === 'win32' ? 'aiops-backend.exe' : 'aiops-backend'
      cmd = path.join(cwd, exeName)

      // 在非 Windows 平台启动前赋予可执行权限作为运行时防护机制
      if (os.platform() !== 'win32') {
        try {
          const fs = require('fs')
          if (fs.existsSync(cmd)) {
            fs.chmodSync(cmd, '755')
          }
        } catch (err) {
          console.error('[Main] Failed to chmod backend binary:', err)
        }
      }

      args = [
        '--host', '127.0.0.1',
        '--port', String(BACKEND_PORT),
      ]
    }

    console.log(`[Main] Starting backend: ${cmd} ${args.join(' ')}`)

    let resolved = false
    const resolveOnce = () => {
      if (!resolved) {
        resolved = true
        resolve()
      }
    }

    try {
      backendProcess = spawn(cmd, args, {
        cwd,
        stdio: 'pipe',
        shell: false,
        env: { ...process.env, PYTHONUNBUFFERED: '1' },
      })

      backendProcess.stdout?.on('data', (data: Buffer) => {
        const text = data.toString()
        // 解析后端实际绑定的端口
        const match = text.match(/AIOPS_BACKEND_PORT=(\d+)/)
        if (match) {
          BACKEND_PORT = parseInt(match[1], 10)
          console.log(`[Main] Backend port: ${BACKEND_PORT}`)
          // 延迟 1.5 秒等待 uvicorn 实际启动
          setTimeout(resolveOnce, 1500)
        }
        // uvicorn 启动成功标志
        if (text.includes('Application startup complete')) {
          resolveOnce()
        }
        console.log(`[Backend] ${text.trim()}`)
      })

      backendProcess.stderr?.on('data', (data: Buffer) => {
        const text = data.toString()
        // uvicorn 将日志写到 stderr
        if (text.includes('Application startup complete') || text.includes('Uvicorn running')) {
          resolveOnce()
        }
        console.error(`[Backend ERR] ${text.trim()}`)
      })

      backendProcess.on('close', (code: number | null) => {
        console.log(`[Backend] process exited with code ${code}`)
        backendProcess = null
        resolveOnce()  // 确保 Promise 不会永久 pending
      })

      backendProcess.on('error', (err) => {
        console.error('[Main] Failed to start backend:', err)
        resolveOnce()
      })

      // 最长等待 15 秒
      setTimeout(resolveOnce, 15000)
    } catch (err) {
      console.error('[Main] Failed to spawn backend:', err)
      resolveOnce()
    }
  })
}

function stopBackend() {
  if (backendProcess) {
    backendProcess.kill()
    backendProcess = null
  }
}

// ── window creation ──────────────────────────────────────────────────────────
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    frame: false,          // 使用自定义标题栏
    titleBarStyle: 'hidden',
    backgroundColor: '#0d0d0f',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
    icon: path.join(__dirname, '../public/icon.png'),
  })

  // Load URL
  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  // Open external links in system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
}

// ── IPC handlers ─────────────────────────────────────────────────────────────
ipcMain.handle('window:minimize', () => mainWindow?.minimize())
ipcMain.handle('window:maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize()
  } else {
    mainWindow?.maximize()
  }
})
ipcMain.handle('window:close', () => mainWindow?.close())
ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized())

// Settings store
ipcMain.handle('store:get', (_event, key: string) => store?.get(key))
ipcMain.handle('store:set', (_event, key: string, value: unknown) => store?.set(key, value))
ipcMain.handle('store:delete', (_event, key: string) => store?.delete(key))
ipcMain.handle('store:getAll', () => store?.store || {})

// Backend port info
ipcMain.handle('backend:getPort', () => BACKEND_PORT)

// Send desktop notification
ipcMain.handle('notify', (_event, title: string, body: string) => {
  if (Notification.isSupported()) {
    new Notification({ title, body }).show()
  }
})

// ── app lifecycle ─────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  // 等待后端启动就绪（含端口解析），再打开窗口
  await startBackend()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  stopBackend()
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  stopBackend()
})
