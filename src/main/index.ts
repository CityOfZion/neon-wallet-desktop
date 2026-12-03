import { BSUtilsHelper } from '@cityofzion/blockchain-service'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { app, BrowserWindow, dialog, session, shell } from 'electron'
import { join } from 'path'

import { mainApi } from '@shared/api/main'
import { SharedConstantsHelper } from '@shared/helpers/SharedConstantsHelper'
import { SharedEnvHelper } from '@shared/helpers/SharedEnvHelper'

import * as packageJson from '../../package.json'
import icon from '../../resources/icon.png?asset'
import { MainAnalyticsHelper } from './analytics'
import { MainBlockchainServiceHelper } from './blockchain-service'
import { MainDeeplinkHelper } from './deeplink'
import { MainEncryptionHelper } from './encryption'
import { MainHardwareWalletHelper } from './hardware-wallet'
import { MainMenuHelper } from './menu'
import { MainSentryHelper } from './sentry'
import { MainUpdaterHelper } from './updater'
import { MainWebAuthHelper } from './web-auth'
import { MainWindowHelper } from './window'

const isLinux = process.platform === 'linux'
const isMac = process.platform === 'darwin'
const devRendererUrl = is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined
const allowedWebviewOrigins = [SharedConstantsHelper.BUY_AND_SELL_URL]

let mainWindow: BrowserWindow | null = null
const width = 1356
const height = 800

SharedEnvHelper.setup()
MainSentryHelper.setup()
MainDeeplinkHelper.setupProtocol()

function createWindow(): void {
  mainWindow = new BrowserWindow({
    title: `${SharedConstantsHelper.APP_NAME} ${packageJson.version}`,
    width,
    height,
    minWidth: width,
    minHeight: height,
    titleBarStyle: 'hidden',
    trafficLightPosition: isMac ? { x: 12, y: 8 } : undefined,
    // Must match the AppBar colors (gray-800 and gray-100)
    titleBarOverlay: isMac
      ? undefined
      : { color: '#293139', symbolColor: '#b0c0c8', height: SharedConstantsHelper.TITLE_BAR_HEIGHT },
    show: false,
    backgroundColor: '#1a2026',
    ...(isLinux ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      webviewTag: true,
    },
  })

  if (!isMac) mainWindow.setMenuBarVisibility(false)

  mainWindow.on('ready-to-show', async () => {
    await BSUtilsHelper.wait(500)

    mainWindow?.show()
  })

  // Chromium commits localStorage (redux-persist) to disk lazily, so writes made right before closing can be lost
  mainWindow.on('close', () => {
    mainWindow?.webContents.session.flushStorageData()
  })

  mainWindow.on('page-title-updated', function (event) {
    event.preventDefault()
  })

  mainWindow.webContents.setWindowOpenHandler(details => {
    try {
      const { hostname } = new URL(details.url)
      if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
        shell.openExternal(details.url)
      }
    } catch {
      // Invalid URL: ignore
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload

    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true

    try {
      if (!allowedWebviewOrigins.includes(new URL(params.src).origin)) event.preventDefault()
    } catch {
      event.preventDefault()
    }
  })

  mainWindow.webContents.on('did-attach-webview', (_event, webContents) => {
    webContents.setWindowOpenHandler(details => {
      if (details.url.startsWith('https://')) shell.openExternal(details.url)

      return { action: 'deny' }
    })
  })

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (isLinux && input.key === 'Alt') event.preventDefault()
  })

  if (is.dev && devRendererUrl) {
    mainWindow.loadURL(devRendererUrl)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

async function initialize() {
  if (devRendererUrl) {
    electronApp.setAppUserModelId('com.electron.neon3.dev')
    app.setPath('userData', `${app.getPath('userData')} (development)`)
  } else {
    electronApp.setAppUserModelId('com.electron.neon3')
  }

  const gotTheLock = app.requestSingleInstanceLock()
  if (!gotTheLock) {
    app.quit()
    return
  }

  app.on('second-instance', (_event, commandLine) => {
    // The commandLine is an array of strings, where the last element is the deep link URL
    const deeplinkUrl = commandLine.pop()

    if (!mainWindow) {
      MainDeeplinkHelper.initialUri = deeplinkUrl
      return
    }

    if (mainWindow.isMinimized()) {
      mainWindow.restore()
    }

    mainWindow.focus()

    if (deeplinkUrl) {
      mainApi.send('deeplink:connection', deeplinkUrl)
    }
  })

  app.on('before-quit', () => {
    session.defaultSession.flushStorageData()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })

  app.on('activate', function () {
    // On macOS, it's common to re-create a window in the app when the dock icon is clicked and there are no other windows open
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window, { zoom: true })

    if (!isMac) MainMenuHelper.setupZoomShortcuts(window)
  })

  await Promise.all([MainBlockchainServiceHelper.setup(), app.whenReady()]).catch(error => {
    dialog.showErrorBox(
      'Initialization Error',
      `Failed to start ${SharedConstantsHelper.APP_NAME}:${error instanceof Error ? error.message : 'Unknown error'}\n\nPlease restart the application or contact support.`
    )

    app.quit()
  })

  MainDeeplinkHelper.setupHandler()
  MainWindowHelper.setupHandlers()
  MainEncryptionHelper.setupHandlers()
  MainUpdaterHelper.setupHandlers()
  MainHardwareWalletHelper.setupHandlers()
  MainAnalyticsHelper.setupHandlers()
  MainWebAuthHelper.setupHandlers()

  MainMenuHelper.setup()

  createWindow()
}

initialize()
