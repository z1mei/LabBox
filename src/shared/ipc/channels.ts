import type {
  AcceptSnifferInput,
  AppSettings,
  AttachFilesInput,
  EditableFileCategory,
  ImportTaskInput,
  PlatformInfo,
  SnifferEventItem,
  StartWorkResult,
  TaskWithFiles,
  UpdateCheckResult,
  UpdateDownloadProgress,
  UpdateReleaseAsset,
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
  FILES_OPEN_COURSE_FOLDER: 'labbox:files:open-course-folder',
  FILES_RELINK: 'labbox:files:relink',
  FILES_SET_ROLE: 'labbox:files:set-role',
  FILES_DELETE: 'labbox:files:delete',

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
  CLIPBOARD_READ_FILES: 'labbox:clipboard:read-files',

  UPDATE_CHECK: 'labbox:update:check',
  UPDATE_GET_LAST: 'labbox:update:get-last',
  UPDATE_DOWNLOAD: 'labbox:update:download',
  UPDATE_CANCEL_DOWNLOAD: 'labbox:update:cancel-download',
  UPDATE_OPEN_DOWNLOADED: 'labbox:update:open-downloaded',
  UPDATE_OPEN_REPO: 'labbox:update:open-repo',
  UPDATE_ON_AVAILABLE: 'labbox:update:on-available',
  UPDATE_ON_PROGRESS: 'labbox:update:on-progress',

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
  openCourseFolder: (sampleTaskId: string) => Promise<void>;
  relinkFile: (taskId: string, fileId: string, newLocalPath: string) => Promise<TaskWithFiles>;
  setTaskFileRole: (
    taskId: string,
    fileId: string,
    category: EditableFileCategory
  ) => Promise<TaskWithFiles>;
  deleteTaskFile: (
    taskId: string,
    fileId: string,
    deleteFromDisk?: boolean
  ) => Promise<TaskWithFiles>;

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
  readClipboardFiles: () => Promise<string[]>;

  checkForUpdates: () => Promise<UpdateCheckResult>;
  getLastUpdateResult: () => Promise<UpdateCheckResult | null>;
  downloadUpdate: (asset: UpdateReleaseAsset) => Promise<UpdateDownloadProgress>;
  cancelUpdateDownload: () => Promise<void>;
  openDownloadedUpdate: (savedPath: string, revealOnly?: boolean) => Promise<void>;
  openUpdateUrl: (url?: string) => Promise<void>;
  onUpdateAvailable: (callback: (result: UpdateCheckResult) => void) => () => void;
  onUpdateDownloadProgress: (callback: (progress: UpdateDownloadProgress) => void) => () => void;

  onNavigateTask: (callback: (taskId: string) => void) => () => void;
  getPathForFile: (file: File) => string;
}
