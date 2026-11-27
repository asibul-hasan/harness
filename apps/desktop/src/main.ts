import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray,
} from 'electron'
import { createDaemonServer, type DaemonRuntime } from '@aidly-ai/daemon'
import { createElectronSecretStore } from './secret-store.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let daemonRuntime: DaemonRuntime | null = null
let daemonBaseUrl = ''
const authToken = crypto.randomBytes(32).toString('hex')
let isQuitting = false

function resolveDesktopPaths(): { workbenchRoot: string; webDistDir: string; iconPath: string } {
  if (app.isPackaged) {
    const resRoot = process.resourcesPath
    return {
      workbenchRoot: process.env.WORKBENCH_HOME || path.join(resRoot, 'workbench'),
      webDistDir: path.join(resRoot, 'web'),
      iconPath: path.join(__dirname, '..', 'assets', 'icon.png'),
    }
  }
  const repoRoot = path.resolve(__dirname, '..', '..', '..')
  return {
    workbenchRoot: process.env.WORKBENCH_HOME || repoRoot,
    webDistDir: path.join(repoRoot, 'apps', 'web', 'dist'),
    iconPath: path.join(__dirname, '..', 'assets', 'icon.png'),
  }
}

async function startEmbeddedDaemon(): Promise<void> {
  const { workbenchRoot, webDistDir } = resolveDesktopPaths()
  const dataDir = process.env.AIDLY_DATA_DIR || path.join(os.homedir(), '.local', 'share', 'aidly-ai')
  fs.mkdirSync(dataDir, { recursive: true })

  daemonRuntime = createDaemonServer({
    workbenchRoot,
    dataDir,
    host: '127.0.0.1',
    port: 0,
    webDistDir,
    authToken,
    secretStore: createElectronSecretStore(dataDir),
  })

  await new Promise<void>((resolve) => {
    daemonRuntime!.server.listen(0, '127.0.0.1', () => resolve())
  })
  const addr = daemonRuntime.server.address() as { port: number }
  daemonBaseUrl = `http://127.0.0.1:${addr.port}`
  console.log(`[aidly-desktop] Embedded daemon ready at ${daemonBaseUrl}`)
}

function createWindow(): void {
  const { iconPath } = resolveDesktopPaths()
  const icon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    show: false,
    title: 'Aidly AI',
    backgroundColor: '#111827',
    autoHideMenuBar: true,
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
    mainWindow?.focus()
  })

  mainWindow.webContents.on('did-fail-load', (_ev, code, desc) => {
    console.error(`[aidly-desktop] Failed to load UI (${code}): ${desc}`)
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devOrigin = process.env.AIDLY_DEV_WEB_URL || ''
    const allowed =
      url.startsWith(daemonBaseUrl) || (devOrigin && url.startsWith(devOrigin))
    if (!allowed) {
      event.preventDefault()
      if (url.startsWith('https://')) void shell.openExternal(url)
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  const devUrl = process.env.AIDLY_DEV_WEB_URL
  if (devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadURL(`${daemonBaseUrl}/`)
  }
}

function createTray(): void {
  const { iconPath, workbenchRoot } = resolveDesktopPaths()
  if (!fs.existsSync(iconPath)) return
  const img = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
  tray = new Tray(img)
  tray.setToolTip('Aidly AI — Personal Engineering Harness')
  const menu = Menu.buildFromTemplate([
    {
      label: 'Open Aidly AI',
      click: () => {
        if (!mainWindow) createWindow()
        else {
          if (mainWindow.isMinimized()) mainWindow.restore()
          mainWindow.show()
          mainWindow.focus()
        }
      },
    },
    {
      label: 'Open Workbench Folder',
      click: () => void shell.openPath(workbenchRoot),
    },
    { type: 'separator' },
    {
      label: 'Quit Aidly AI',
      click: () => {
        isQuitting = true
        app.quit()
      },
    },
  ])
  tray.setContextMenu(menu)
  tray.on('double-click', () => {
    if (!mainWindow) createWindow()
    else mainWindow.show()
  })
}

function registerIpc(): void {
  ipcMain.handle('aidly:get-daemon-config', () => ({
    baseUrl: daemonBaseUrl,
    authToken,
  }))

  ipcMain.handle('aidly:pick-directory', async (_ev, defaultPath?: string) => {
    const options: Electron.OpenDialogOptions = {
      title: 'Select Project Repository Directory',
      defaultPath: defaultPath || path.join(os.homedir(), 'Development'),
      properties: ['openDirectory', 'createDirectory'],
    }
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options)
    return res.canceled ? null : res.filePaths[0] || null
  })

  ipcMain.handle('aidly:notify', (_ev, payload: { title: string; body: string }) => {
    if (Notification.isSupported()) {
      new Notification({ title: payload.title, body: payload.body }).show()
    }
  })

  ipcMain.handle('aidly:open-external', (_ev, url: string) => {
    if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
      return shell.openExternal(url)
    }
    return undefined
  })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    registerIpc()
    await startEmbeddedDaemon()
    createWindow()
    createTray()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      isQuitting = true
      app.quit()
    }
  })

  app.on('before-quit', (e) => {
    if (daemonRuntime) {
      e.preventDefault()
      const rt = daemonRuntime
      daemonRuntime = null
      void rt.close().finally(() => {
        isQuitting = true
        app.quit()
      })
    }
  })
}
