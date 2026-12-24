export type PlatformOS = 'win32' | 'darwin' | 'linux';

export type TaskStatus = 'not_started' | 'in_progress' | 'completed' | 'archived';

export type FileRole = 'source' | 'material' | 'work';

export type EditableFileCategory = 'primary_work' | 'material';

export type UrgencyBucket = 'overdue' | 'due_24h' | 'due_3d' | 'upcoming' | 'completed';

export interface PlatformInfo {
  os: PlatformOS;
  arch: string;
  appVersion: string;
}

export interface AssignmentTask {
  id: string;
  semester: string;
  courseName: string;
  experimentLabel: string;
  deadline: string;
  status: TaskStatus;
  relativeTaskDir: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ManagedFileRecord {
  id: string;
  taskId: string;
  role: FileRole;
  originalName: string;
  relativePath: string;
  extension: string;
  sizeBytes: number;
  isFromArchive: boolean;
  isPrimary: boolean;
  lastOpenedAt: string | null;
  createdAt: string;
  missing?: boolean;
}

export interface TaskWithFiles extends AssignmentTask {
  files: ManagedFileRecord[];
  absoluteTaskDir: string;
}

export interface SnifferEventItem {
  id: string;
  sourcePath: string;
  fileName: string;
  extension: string;
  sizeBytes: number;
  fileHash: string;
  detectedAt: string;
  status: 'pending' | 'accepted' | 'ignored';
  suggestedCourse: string;
  suggestedExperiment: string;
  suggestedRole: 'source' | 'material';
  matchedReasons: string[];
}

export interface WeChatPathCandidate {
  path: string;
  label: string;
  exists: boolean;
  requiresPermissionGrant?: boolean;
}

export interface AppSettings {
  workspaceRoot: string;
  currentSemester: string;
  autoSemester: boolean;
  semesters: string[];
  courses: string[];
  studentId: string;
  studentName: string;
  wechatDirectories: string[];
  wechatConfirmed: boolean;
  snifferEnabled: boolean;
  snifferPositiveKeywords: string[];
  snifferNegativeKeywords: string[];
  reminderHoursBefore: number[];
  onboardingCompleted: boolean;
  minimizeToTray: boolean;
  autoCheckUpdates: boolean;
}

export interface ImportTaskInput {
  filePaths: string[];
  semester: string;
  courseName: string;
  experimentLabel: string;
  deadline: string;
  notes?: string;
}

export interface AttachFilesInput {
  taskId: string;
  filePaths: string[];
  role: 'material' | 'work';
}

export interface UpdateTaskInput {
  id: string;
  semester?: string;
  courseName?: string;
  experimentLabel?: string;
  deadline?: string;
  status?: TaskStatus;
  notes?: string;
}

export interface AcceptSnifferInput {
  eventId: string;
  mode: 'new_task' | 'attach_material';
  semester?: string;
  courseName?: string;
  experimentLabel?: string;
  deadline?: string;
  targetTaskId?: string;
}

export interface StartWorkResult {
  task: TaskWithFiles;
  openedFile: ManagedFileRecord;
  createdNewFile: boolean;
  warningMessage?: string;
}

export interface UpdateReleaseAsset {
  name: string;
  sizeBytes: number;
  downloadUrl: string;
}

export type UpdateCheckStatus = 'idle' | 'up_to_date' | 'update_available' | 'error';

export interface UpdateCheckResult {
  status: UpdateCheckStatus;
  currentVersion: string;
  latestVersion?: string;
  releaseName?: string;
  releaseUrl: string;
  releaseNotes?: string;
  publishedAt?: string;
  matchedAsset?: UpdateReleaseAsset | null;
  checkedAt: string;
  errorMessage?: string;
}

export interface UpdateDownloadProgress {
  status: 'downloading' | 'completed' | 'cancelled' | 'error';
  assetName: string;
  receivedBytes: number;
  totalBytes: number;
  percent: number;
  savedPath?: string;
  errorMessage?: string;
}
