import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, nativeImage } from 'electron';
import { IPC_CHANNELS } from '@shared/index';
import { registerIpcHandlers } from './ipc/registerHandlers';
import { DatabaseService } from './modules/database/DatabaseService';
import { SystemIntegrationService } from './modules/launcher/SystemIntegrationService';
import { WeChatSnifferService } from './modules/sniffer/WeChatSnifferService';
import { StorageService } from './modules/storage/StorageService';
import { TaskApplicationService } from './modules/tasks/TaskApplicationService';
import { UpdateService } from './modules/updater/UpdateService';
import { createPlatformAdapter } from './platform';

let mainWindow: BrowserWindow | null = null;
let isQuitting = false;
let dbService: DatabaseService | null = null;
let snifferService: WeChatSnifferService | null = null;
let systemService: SystemIntegrationService | null = null;
let updateService: UpdateService | null = null;

const platformAdapter = createPlatformAdapter();

if (process.platform === 'win32') {
  app.setAppUserModelId('com.labbox.app');
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function resolveAppIcon(): Electron.NativeImage | undefined {
  const candidates = [
    path.join(app.getAppPath(), 'resources', 'icon.png'),
    path.join(__dirname, '../../resources/icon.png')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate);
      if (!img.isEmpty()) return img;
    }
  }
  return undefined;
}

function createWindow(): void {
  const platformWindowOpts = platformAdapter.getWindowOptions();
  const appIcon = resolveAppIcon();
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#FAFBFD',
    icon: appIcon,
    ...platformWindowOpts,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && dbService?.getSettings().minimizeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

async function bootstrap(): Promise<void> {
  const dbPath = path.join(app.getPath('userData'), 'labbox.db');
  dbService = await DatabaseService.create(dbPath, platformAdapter.getDefaultWorkspaceRoot());
  const storageService = new StorageService();

  snifferService = new WeChatSnifferService(dbService, (detected) => {
    mainWindow?.webContents.send(IPC_CHANNELS.SNIFFER_ON_DETECTED, detected);
    systemService?.notifySnifferDetected(detected.fileName);
  });

  systemService = new SystemIntegrationService(
    platformAdapter,
    dbService,
    () => mainWindow,
    showMainWindow,
    () => {
      if (snifferService) {
        const items = snifferService.scanRecentFilesNow();
        for (const item of items) {
          mainWindow?.webContents.send(IPC_CHANNELS.SNIFFER_ON_DETECTED, item);
        }
        showMainWindow();
      }
    },
    () => {
      isQuitting = true;
      app.quit();
    },
    (taskId) => {
      mainWindow?.webContents.send(IPC_CHANNELS.UI_NAVIGATE_TASK, taskId);
    }
  );

  const taskAppService = new TaskApplicationService(dbService, storageService, systemService);

  updateService = new UpdateService(dbService, platformAdapter.os, process.arch, (result) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.UPDATE_ON_AVAILABLE, result);
    }
  });

  registerIpcHandlers({
    platform: platformAdapter,
    db: dbService,
    tasks: taskAppService,
    sniffer: snifferService,
    updater: updateService,
    getMainWindow: () => mainWindow
  });

  createWindow();
  systemService.initTray();
  systemService.startReminderScheduler();
  updateService.scheduleStartupCheck();
  await snifferService.startOrReload();
  if (dbService.getSettings().wechatConfirmed) {
    snifferService.scanRecentFilesNow();
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  void app.whenReady().then(bootstrap);

  app.on('activate', () => {
    showMainWindow();
  });

  app.on('before-quit', async () => {
    isQuitting = true;
    updateService?.destroy();
    await snifferService?.stop();
    systemService?.destroy();
    dbService?.close();
  });

  app.on('window-all-closed', () => {
    if (platformAdapter.shouldQuitOnAllWindowsClosed()) {
      app.quit();
    }
  });
}
