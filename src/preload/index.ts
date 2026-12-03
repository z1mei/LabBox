import { contextBridge, ipcRenderer, webUtils } from 'electron';
import {
  IPC_CHANNELS,
  type AcceptSnifferInput,
  type AppSettings,
  type AttachFilesInput,
  type ImportTaskInput,
  type LabBoxApi,
  type SnifferEventItem,
  type UpdateTaskInput
} from '@shared/index';

const api: LabBoxApi = {
  getPlatformInfo: () => ipcRenderer.invoke(IPC_CHANNELS.PLATFORM_INFO),

  listTasks: () => ipcRenderer.invoke(IPC_CHANNELS.TASKS_LIST),
  importTask: (input: ImportTaskInput) => ipcRenderer.invoke(IPC_CHANNELS.TASKS_IMPORT, input),
  updateTask: (input: UpdateTaskInput) => ipcRenderer.invoke(IPC_CHANNELS.TASKS_UPDATE, input),
  deleteTask: (taskId: string, deleteFiles?: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.TASKS_DELETE, taskId, deleteFiles),
  attachFiles: (input: AttachFilesInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.TASKS_ATTACH_FILES, input),

  openManagedFile: (taskId: string, fileId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.FILES_OPEN, taskId, fileId),
  startOrContinueWork: (taskId: string, preferredTemplateFileId?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.FILES_START_WORK, taskId, preferredTemplateFileId),
  copyMaterialToWork: (taskId: string, materialFileId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.FILES_COPY_MATERIAL_TO_WORK, taskId, materialFileId),
  revealInExplorer: (taskId: string, fileId?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.FILES_REVEAL, taskId, fileId),
  relinkFile: (taskId: string, fileId: string, newLocalPath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.FILES_RELINK, taskId, fileId, newLocalPath),

  detectWeChatPaths: () => ipcRenderer.invoke(IPC_CHANNELS.SNIFFER_DETECT_PATHS),
  resolveWeChatPath: (pickedPath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SNIFFER_RESOLVE_PATH, pickedPath),
  listPendingSnifferEvents: () => ipcRenderer.invoke(IPC_CHANNELS.SNIFFER_LIST_PENDING),
  scanWeChatNow: () => ipcRenderer.invoke(IPC_CHANNELS.SNIFFER_SCAN_NOW),
  acceptSnifferEvent: (input: AcceptSnifferInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.SNIFFER_ACCEPT, input),
  ignoreSnifferEvent: (eventId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SNIFFER_IGNORE, eventId),
  ignoreAllSnifferEvents: () => ipcRenderer.invoke(IPC_CHANNELS.SNIFFER_IGNORE_ALL),
  onSnifferDetected: (callback: (event: SnifferEventItem) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, event: SnifferEventItem) => callback(event);
    ipcRenderer.on(IPC_CHANNELS.SNIFFER_ON_DETECTED, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.SNIFFER_ON_DETECTED, listener);
  },

  getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, patch),
  pickDirectory: (title?: string) => ipcRenderer.invoke(IPC_CHANNELS.DIALOG_PICK_DIRECTORY, title),
  pickFiles: (title?: string) => ipcRenderer.invoke(IPC_CHANNELS.DIALOG_PICK_FILES, title),

  onNavigateTask: (callback: (taskId: string) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, taskId: string) => callback(taskId);
    ipcRenderer.on(IPC_CHANNELS.UI_NAVIGATE_TASK, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.UI_NAVIGATE_TASK, listener);
  },

  getPathForFile: (file: File) => webUtils.getPathForFile(file)
};

contextBridge.exposeInMainWorld('labbox', api);
