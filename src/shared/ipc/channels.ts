import type {
  AcceptSnifferInput,
  AppSettings,
  AttachFilesInput,
  ImportTaskInput,
  PlatformInfo,
  SnifferEventItem,
  StartWorkResult,
  TaskWithFiles,
  UpdateTaskInput,
  WeChatPathCandidate
} from '../types/domain';

export const IPC_CHANNELS = {
  PLATFORM_INFO: 'labbox:platform:info',

  TASKS_LIST: 'labbox:tasks:list',
  TASKS_IMPORT: 'labbox:tasks:import',
  TASKS_UPDATE: 'labbox:tasks:update',
  TASKS_DELETE: 'labbox:tasks:delete',
  TASKS_ATTACH_FILES: 'labbox:tasks:attach-files',

  FILES_OPEN: 'labbox:files:open',
  FILES_START_WORK: 'labbox:files:start-work',
  FILES_COPY_MATERIAL_TO_WORK: 'labbox:files:copy-material-to-work',
  FILES_REVEAL: 'labbox:files:reveal',
  FILES_RELINK: 'labbox:files:relink',

  SNIFFER_DETECT_PATHS: 'labbox:sniffer:detect-paths',
  SNIFFER_RESOLVE_PATH: 'labbox:sniffer:resolve-path',
  SNIFFER_LIST_PENDING: 'labbox:sniffer:list-pending',
  SNIFFER_SCAN_NOW: 'labbox:sniffer:scan-now',
  SNIFFER_ACCEPT: 'labbox:sniffer:accept',
  SNIFFER_IGNORE: 'labbox:sniffer:ignore',
  SNIFFER_IGNORE_ALL: 'labbox:sniffer:ignore-all',
  SNIFFER_ON_DETECTED: 'labbox:sniffer:on-detected',

  SETTINGS_GET: 'labbox:settings:get',
  SETTINGS_UPDATE: 'labbox:settings:update',
  DIALOG_PICK_DIRECTORY: 'labbox:dialog:pick-directory',
  DIALOG_PICK_FILES: 'labbox:dialog:pick-files',

  UI_NAVIGATE_TASK: 'labbox:ui:navigate-task'
} as const;

export interface LabBoxApi {
  getPlatformInfo: () => Promise<PlatformInfo>;

  listTasks: () => Promise<TaskWithFiles[]>;
  importTask: (input: ImportTaskInput) => Promise<TaskWithFiles>;
  updateTask: (input: UpdateTaskInput) => Promise<TaskWithFiles>;
  deleteTask: (taskId: string, deleteFiles?: boolean) => Promise<void>;
  attachFiles: (input: AttachFilesInput) => Promise<TaskWithFiles>;

  openManagedFile: (taskId: string, fileId: string) => Promise<TaskWithFiles>;
  startOrContinueWork: (
    taskId: string,
    preferredTemplateFileId?: string
  ) => Promise<StartWorkResult>;
  copyMaterialToWork: (taskId: string, materialFileId: string) => Promise<StartWorkResult>;
  revealInExplorer: (taskId: string, fileId?: string) => Promise<void>;
  relinkFile: (taskId: string, fileId: string, newLocalPath: string) => Promise<TaskWithFiles>;

  detectWeChatPaths: () => Promise<WeChatPathCandidate[]>;
  resolveWeChatPath: (pickedPath: string) => Promise<WeChatPathCandidate[]>;
  listPendingSnifferEvents: () => Promise<SnifferEventItem[]>;
  scanWeChatNow: () => Promise<SnifferEventItem[]>;
  acceptSnifferEvent: (input: AcceptSnifferInput) => Promise<TaskWithFiles>;
  ignoreSnifferEvent: (eventId: string) => Promise<void>;
  ignoreAllSnifferEvents: () => Promise<void>;
  onSnifferDetected: (callback: (event: SnifferEventItem) => void) => () => void;

  getSettings: () => Promise<AppSettings>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  pickDirectory: (title?: string) => Promise<string | null>;
  pickFiles: (title?: string) => Promise<string[]>;

  onNavigateTask: (callback: (taskId: string) => void) => () => void;
  getPathForFile: (file: File) => string;
}
