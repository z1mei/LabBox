import { app, dialog, ipcMain, type BrowserWindow } from 'electron';
import {
  IPC_CHANNELS,
  type AcceptSnifferInput,
  type AppSettings,
  type AttachFilesInput,
  type EditableFileCategory,
  type ImportTaskInput,
  type UpdateReleaseAsset,
  type UpdateTaskInput
} from '@shared/index';
import type { IPlatformAdapter } from '../platform';
import type { DatabaseService } from '../modules/database/DatabaseService';
import { readClipboardFilePaths } from '../modules/launcher/clipboardFiles';
import type { WeChatSnifferService } from '../modules/sniffer/WeChatSnifferService';
import type { TaskApplicationService } from '../modules/tasks/TaskApplicationService';
import type { UpdateService } from '../modules/updater/UpdateService';

export interface HandlerDeps {
  platform: IPlatformAdapter;
  db: DatabaseService;
  tasks: TaskApplicationService;
  sniffer: WeChatSnifferService;
  updater: UpdateService;
  getMainWindow: () => BrowserWindow | null;
}

export function registerIpcHandlers(deps: HandlerDeps): void {
  const { platform, db, tasks, sniffer, updater, getMainWindow } = deps;

  ipcMain.handle(IPC_CHANNELS.PLATFORM_INFO, () => ({
    os: platform.os,
    arch: process.arch,
    appVersion: app.getVersion()
  }));

  // Tasks
  ipcMain.handle(IPC_CHANNELS.TASKS_LIST, () => tasks.listTasks());
  ipcMain.handle(IPC_CHANNELS.TASKS_IMPORT, (_e, input: ImportTaskInput) =>
    tasks.importTask(input)
  );
  ipcMain.handle(IPC_CHANNELS.TASKS_UPDATE, (_e, input: UpdateTaskInput) =>
    tasks.updateTask(input)
  );
  ipcMain.handle(IPC_CHANNELS.TASKS_DELETE, (_e, taskId: string, deleteFiles?: boolean) =>
    tasks.deleteTask(taskId, deleteFiles)
  );
  ipcMain.handle(IPC_CHANNELS.TASKS_ATTACH_FILES, (_e, input: AttachFilesInput) =>
    tasks.attachFiles(input)
  );

  // Files
  ipcMain.handle(IPC_CHANNELS.FILES_OPEN, (_e, taskId: string, fileId: string) =>
    tasks.openManagedFile(taskId, fileId)
  );
  ipcMain.handle(
    IPC_CHANNELS.FILES_START_WORK,
    (_e, taskId: string, preferredTemplateFileId?: string) =>
      tasks.startOrContinueWork(taskId, preferredTemplateFileId)
  );
  ipcMain.handle(
    IPC_CHANNELS.FILES_COPY_MATERIAL_TO_WORK,
    (_e, taskId: string, materialFileId: string) =>
      tasks.copyMaterialToWork(taskId, materialFileId)
  );
  ipcMain.handle(IPC_CHANNELS.FILES_REVEAL, (_e, taskId: string, fileId?: string) =>
    tasks.revealInExplorer(taskId, fileId)
  );
  ipcMain.handle(IPC_CHANNELS.FILES_OPEN_COURSE_FOLDER, (_e, sampleTaskId: string) =>
    tasks.openCourseFolder(sampleTaskId)
  );
  ipcMain.handle(
    IPC_CHANNELS.FILES_RELINK,
    (_e, taskId: string, fileId: string, newLocalPath: string) =>
      tasks.relinkFile(taskId, fileId, newLocalPath)
  );
  ipcMain.handle(
    IPC_CHANNELS.FILES_SET_ROLE,
    (_e, taskId: string, fileId: string, category: EditableFileCategory) =>
      tasks.setTaskFileRole(taskId, fileId, category)
  );
  ipcMain.handle(
    IPC_CHANNELS.FILES_DELETE,
    (_e, taskId: string, fileId: string, deleteFromDisk?: boolean) =>
      tasks.deleteTaskFile(taskId, fileId, deleteFromDisk)
  );

  // Sniffer
  ipcMain.handle(IPC_CHANNELS.SNIFFER_DETECT_PATHS, () => platform.detectWeChatDirectories());
  ipcMain.handle(IPC_CHANNELS.SNIFFER_RESOLVE_PATH, (_e, pickedPath: string) =>
    platform.resolveWeChatInputPath(pickedPath)
  );
  ipcMain.handle(IPC_CHANNELS.SNIFFER_LIST_PENDING, () => db.listPendingSnifferEvents());
  ipcMain.handle(IPC_CHANNELS.SNIFFER_SCAN_NOW, () => sniffer.scanRecentFilesNow());
  ipcMain.handle(IPC_CHANNELS.SNIFFER_ACCEPT, (_e, input: AcceptSnifferInput) =>
    tasks.acceptSnifferEvent(input)
  );
  ipcMain.handle(IPC_CHANNELS.SNIFFER_IGNORE, (_e, eventId: string) => {
    db.updateSnifferEventStatus(eventId, 'ignored');
  });
  ipcMain.handle(IPC_CHANNELS.SNIFFER_IGNORE_ALL, () => {
    db.ignoreAllPendingSnifferEvents();
  });

  // Settings & native dialogs
  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, () => db.getSettings());
  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, async (_e, patch: Partial<AppSettings>) => {
    const next = db.updateSettings(patch);
    await sniffer.startOrReload();
    if (
      (patch.wechatConfirmed || patch.wechatDirectories) &&
      next.wechatConfirmed &&
      next.snifferEnabled
    ) {
      sniffer.scanRecentFilesNow();
    }
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.DIALOG_PICK_DIRECTORY, async (_e, title?: string) => {
    const win = getMainWindow();
    const options: Electron.OpenDialogOptions = {
      title: title || '选择文件夹',
      properties: ['openDirectory', 'createDirectory']
    };
    const res = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle(IPC_CHANNELS.DIALOG_PICK_FILES, async (_e, title?: string) => {
    const win = getMainWindow();
    const options: Electron.OpenDialogOptions = {
      title: title || '选择实验报告或配套资料',
      properties: ['openFile', 'multiSelections']
    };
    const res = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    if (res.canceled) return [];
    return res.filePaths;
  });

  ipcMain.handle(IPC_CHANNELS.CLIPBOARD_READ_FILES, () => readClipboardFilePaths());

  // Built-in GitHub Releases Update Channel
  ipcMain.handle(IPC_CHANNELS.UPDATE_CHECK, () => updater.checkForUpdates());
  ipcMain.handle(IPC_CHANNELS.UPDATE_GET_LAST, () => updater.getLastResult());
  ipcMain.handle(IPC_CHANNELS.UPDATE_DOWNLOAD, (_e, asset: UpdateReleaseAsset) =>
    updater.downloadUpdate(asset, (progress) => {
      const win = getMainWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send(IPC_CHANNELS.UPDATE_ON_PROGRESS, progress);
      }
    })
  );
  ipcMain.handle(IPC_CHANNELS.UPDATE_CANCEL_DOWNLOAD, () => {
    updater.cancelDownload();
  });
  ipcMain.handle(
    IPC_CHANNELS.UPDATE_OPEN_DOWNLOADED,
    (_e, savedPath: string, revealOnly?: boolean) =>
      updater.openDownloadedUpdate(savedPath, revealOnly)
  );
  ipcMain.handle(IPC_CHANNELS.UPDATE_OPEN_REPO, (_e, url?: string) => updater.openUpdateUrl(url));
}
