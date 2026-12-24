import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import initSqlJs, { type SqlDatabase } from 'sql.js';
import {
  DEFAULT_NEGATIVE_KEYWORDS,
  DEFAULT_POSITIVE_KEYWORDS,
  type AppSettings,
  type AssignmentTask,
  type EditableFileCategory,
  type ManagedFileRecord,
  type SnifferEventItem,
  type TaskStatus,
  type TaskWithFiles
} from '@shared/index';

const require = createRequire(import.meta.url);

function resolveSqlWasmPath(): string {
  const candidates: string[] = [];
  try {
    const resolved = require.resolve('sql.js/dist/sql-wasm.wasm');
    candidates.push(resolved);
    if (resolved.includes('app.asar')) {
      candidates.push(resolved.replace('app.asar', 'app.asar.unpacked'));
    }
  } catch {
    // 忽略 resolve 失败，尝试备选路径
  }
  if (typeof process.resourcesPath === 'string') {
    candidates.push(
      path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm')
    );
  }
  candidates.push(path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0] ?? 'sql-wasm.wasm';
}

export function getDefaultSemester(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  if (month >= 8) {
    return `${year}-${year + 1}-1`;
  }
  if (month >= 2) {
    return `${year - 1}-${year}-2`;
  }
  return `${year - 1}-${year}-1`;
}

export function createDefaultSettings(defaultWorkspaceRoot: string): AppSettings {
  const currentSemester = getDefaultSemester();
  const [startYear] = currentSemester.split('-').map(Number);
  const sem1 = `${startYear}-${startYear + 1}-1`;
  const sem2 = `${startYear}-${startYear + 1}-2`;

  return {
    workspaceRoot: defaultWorkspaceRoot,
    currentSemester,
    autoSemester: true,
    semesters: Array.from(new Set([currentSemester, sem1, sem2])),
    courses: [],
    studentId: '',
    studentName: '',
    wechatDirectories: [],
    wechatConfirmed: false,
    snifferEnabled: true,
    snifferPositiveKeywords: [...DEFAULT_POSITIVE_KEYWORDS],
    snifferNegativeKeywords: [...DEFAULT_NEGATIVE_KEYWORDS],
    reminderHoursBefore: [72, 24, 3],
    onboardingCompleted: false,
    minimizeToTray: true,
    autoCheckUpdates: true
  };
}

export class DatabaseService {
  private constructor(
    private readonly db: SqlDatabase,
    private readonly dbFilePath: string,
    private readonly defaultWorkspaceRoot: string
  ) {}

  static async create(dbFilePath: string, defaultWorkspaceRoot: string): Promise<DatabaseService> {
    fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
    const wasmPath = resolveSqlWasmPath();
    const SQL = await initSqlJs({
      locateFile: () => wasmPath
    });

    let db: SqlDatabase;
    if (fs.existsSync(dbFilePath)) {
      const buffer = fs.readFileSync(dbFilePath);
      db = new SQL.Database(buffer);
    } else {
      db = new SQL.Database();
    }

    const service = new DatabaseService(db, dbFilePath, defaultWorkspaceRoot);
    service.initializeSchema();
    return service;
  }

  private initializeSchema(): void {
    this.db.run('PRAGMA foreign_keys = ON;');
    this.db.run(`
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        semester TEXT NOT NULL,
        course_name TEXT NOT NULL,
        experiment_label TEXT NOT NULL,
        deadline TEXT NOT NULL,
        status TEXT NOT NULL,
        relative_task_dir TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS task_files (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        role TEXT NOT NULL,
        original_name TEXT NOT NULL,
        relative_path TEXT NOT NULL,
        extension TEXT NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        is_from_archive INTEGER NOT NULL DEFAULT 0,
        is_primary INTEGER NOT NULL DEFAULT 0,
        last_opened_at TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS sniffer_events (
        id TEXT PRIMARY KEY,
        source_path TEXT NOT NULL,
        file_name TEXT NOT NULL,
        extension TEXT NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        file_hash TEXT NOT NULL,
        detected_at TEXT NOT NULL,
        status TEXT NOT NULL,
        suggested_course TEXT NOT NULL,
        suggested_experiment TEXT NOT NULL,
        suggested_role TEXT NOT NULL,
        matched_reasons_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notification_logs (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        threshold_hours INTEGER NOT NULL,
        sent_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_task_files_task_id ON task_files(task_id);
      CREATE INDEX IF NOT EXISTS idx_sniffer_status ON sniffer_events(status);
      CREATE INDEX IF NOT EXISTS idx_sniffer_hash ON sniffer_events(file_hash);
    `);

    const existing = this.getRawSetting('app_settings');
    if (!existing) {
      this.setRawSetting('app_settings', JSON.stringify(createDefaultSettings(this.defaultWorkspaceRoot)));
    }
    this.persist();
  }

  private persist(): void {
    const data = Buffer.from(this.db.export());
    const tmpPath = `${this.dbFilePath}.tmp`;
    fs.writeFileSync(tmpPath, data);
    try {
      fs.renameSync(tmpPath, this.dbFilePath);
    } catch {
      fs.writeFileSync(this.dbFilePath, data);
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    }
  }

  private queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    const stmt = this.db.prepare(sql);
    if (params.length > 0) {
      stmt.bind(params);
    }
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as T);
    }
    stmt.free();
    return rows;
  }

  private getRawSetting(key: string): string | null {
    const rows = this.queryAll<{ value_json: string }>(
      'SELECT value_json FROM settings WHERE key = ?',
      [key]
    );
    return rows[0]?.value_json ?? null;
  }

  private setRawSetting(key: string, valueJson: string): void {
    this.db.run(
      'INSERT INTO settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json',
      [key, valueJson]
    );
  }

  getSettings(): AppSettings {
    const defaults = createDefaultSettings(this.defaultWorkspaceRoot);
    const systemSemester = getDefaultSemester();
    const raw = this.getRawSetting('app_settings');
    if (!raw) return defaults;
    try {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      const autoSemester = parsed.autoSemester ?? defaults.autoSemester;
      const baseSemesters = parsed.semesters?.length ? parsed.semesters : defaults.semesters;
      const semesters = baseSemesters.includes(systemSemester)
        ? baseSemesters
        : [systemSemester, ...baseSemesters];

      return {
        ...defaults,
        ...parsed,
        autoSemester,
        currentSemester: autoSemester
          ? systemSemester
          : parsed.currentSemester || systemSemester,
        semesters,
        studentId: typeof parsed.studentId === 'string' ? parsed.studentId : '',
        studentName: typeof parsed.studentName === 'string' ? parsed.studentName : '',
        courses: Array.isArray(parsed.courses) ? parsed.courses : defaults.courses,
        wechatDirectories: Array.isArray(parsed.wechatDirectories)
          ? parsed.wechatDirectories
          : defaults.wechatDirectories,
        snifferPositiveKeywords: Array.isArray(parsed.snifferPositiveKeywords)
          ? parsed.snifferPositiveKeywords
          : defaults.snifferPositiveKeywords,
        snifferNegativeKeywords: Array.isArray(parsed.snifferNegativeKeywords)
          ? parsed.snifferNegativeKeywords
          : defaults.snifferNegativeKeywords,
        reminderHoursBefore: Array.isArray(parsed.reminderHoursBefore)
          ? parsed.reminderHoursBefore
          : defaults.reminderHoursBefore,
        autoCheckUpdates:
          typeof parsed.autoCheckUpdates === 'boolean'
            ? parsed.autoCheckUpdates
            : defaults.autoCheckUpdates
      };
    } catch {
      return defaults;
    }
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    const next: AppSettings = {
      ...current,
      ...patch
    };
    this.setRawSetting('app_settings', JSON.stringify(next));
    this.persist();
    return next;
  }

  ensureCourseAndSemesterTracked(semester: string, courseName: string): void {
    const settings = this.getSettings();
    const semesters = settings.semesters.includes(semester)
      ? settings.semesters
      : [...settings.semesters, semester];
    const courses =
      courseName && !settings.courses.includes(courseName)
        ? [...settings.courses, courseName]
        : settings.courses;
    if (semesters.length !== settings.semesters.length || courses.length !== settings.courses.length) {
      this.updateSettings({ semesters, courses });
    }
  }

  insertTask(task: AssignmentTask, files: ManagedFileRecord[]): void {
    this.db.run(
      `INSERT INTO tasks (
        id, semester, course_name, experiment_label, deadline, status,
        relative_task_dir, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        task.id,
        task.semester,
        task.courseName,
        task.experimentLabel,
        task.deadline,
        task.status,
        task.relativeTaskDir,
        task.notes,
        task.createdAt,
        task.updatedAt
      ]
    );
    this.insertFilesInternal(files);
    this.ensureCourseAndSemesterTracked(task.semester, task.courseName);
    this.persist();
  }

  addTaskFiles(files: ManagedFileRecord[], newTaskStatus?: TaskStatus): void {
    if (files.length === 0) return;
    this.insertFilesInternal(files);
    const now = new Date().toISOString();
    const taskId = files[0].taskId;
    if (newTaskStatus) {
      this.db.run('UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?', [
        newTaskStatus,
        now,
        taskId
      ]);
    } else {
      this.db.run('UPDATE tasks SET updated_at = ? WHERE id = ?', [now, taskId]);
    }
    this.persist();
  }

  private insertFilesInternal(files: ManagedFileRecord[]): void {
    for (const file of files) {
      if (file.isPrimary) {
        this.db.run(
          "UPDATE task_files SET role = 'material', is_primary = 0 WHERE task_id = ? AND is_primary = 1",
          [file.taskId]
        );
      }
      this.db.run(
        `INSERT INTO task_files (
          id, task_id, role, original_name, relative_path, extension,
          size_bytes, is_from_archive, is_primary, last_opened_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          file.id,
          file.taskId,
          file.role,
          file.originalName,
          file.relativePath,
          file.extension,
          file.sizeBytes,
          file.isFromArchive ? 1 : 0,
          file.isPrimary ? 1 : 0,
          file.lastOpenedAt,
          file.createdAt
        ]
      );
    }
  }

  updateTask(
    id: string,
    patch: Partial<Pick<AssignmentTask, 'semester' | 'courseName' | 'experimentLabel' | 'deadline' | 'status' | 'notes' | 'relativeTaskDir'>>
  ): AssignmentTask | null {
    const existing = this.getTaskRecordById(id);
    if (!existing) return null;

    const cleanPatch = Object.fromEntries(
      Object.entries(patch).filter(([, value]) => value !== undefined)
    ) as Partial<AssignmentTask>;

    const updated: AssignmentTask = {
      ...existing,
      ...cleanPatch,
      updatedAt: new Date().toISOString()
    };

    this.db.run(
      `UPDATE tasks SET
        semester = ?,
        course_name = ?,
        experiment_label = ?,
        deadline = ?,
        status = ?,
        relative_task_dir = ?,
        notes = ?,
        updated_at = ?
      WHERE id = ?`,
      [
        updated.semester ?? '',
        updated.courseName ?? '',
        updated.experimentLabel ?? '',
        updated.deadline ?? '',
        updated.status ?? 'not_started',
        updated.relativeTaskDir ?? '',
        updated.notes ?? '',
        updated.updatedAt,
        id
      ]
    );
    this.ensureCourseAndSemesterTracked(updated.semester, updated.courseName);
    this.persist();
    return updated;
  }

  deleteTask(taskId: string): void {
    this.db.run('DELETE FROM task_files WHERE task_id = ?', [taskId]);
    this.db.run('DELETE FROM notification_logs WHERE task_id = ?', [taskId]);
    this.db.run('DELETE FROM tasks WHERE id = ?', [taskId]);
    this.persist();
  }

  markFileOpened(fileId: string): void {
    const now = new Date().toISOString();
    this.db.run('UPDATE task_files SET last_opened_at = ? WHERE id = ?', [now, fileId]);
    this.persist();
  }

  updateFileRecord(fileId: string, patch: { originalName?: string; relativePath?: string; extension?: string; sizeBytes?: number }): void {
    const rows = this.queryAll<Record<string, unknown>>('SELECT * FROM task_files WHERE id = ?', [fileId]);
    const current = rows[0];
    if (!current) return;

    this.db.run(
      'UPDATE task_files SET original_name = ?, relative_path = ?, extension = ?, size_bytes = ? WHERE id = ?',
      [
        patch.originalName ?? String(current.original_name),
        patch.relativePath ?? String(current.relative_path),
        patch.extension ?? String(current.extension),
        patch.sizeBytes ?? Number(current.size_bytes),
        fileId
      ]
    );
    this.persist();
  }

  setTaskFileRole(taskId: string, fileId: string, category: EditableFileCategory): void {
    const now = new Date().toISOString();
    if (category === 'primary_work') {
      this.db.run(
        "UPDATE task_files SET role = 'material', is_primary = 0 WHERE task_id = ? AND id != ? AND is_primary = 1",
        [taskId, fileId]
      );
      this.db.run(
        "UPDATE task_files SET role = 'work', is_primary = 1 WHERE id = ? AND task_id = ?",
        [fileId, taskId]
      );
    } else {
      this.db.run(
        "UPDATE task_files SET role = 'material', is_primary = 0 WHERE id = ? AND task_id = ?",
        [fileId, taskId]
      );
    }
    this.db.run('UPDATE tasks SET updated_at = ? WHERE id = ?', [now, taskId]);
    this.persist();
  }

  deleteTaskFile(taskId: string, fileId: string): void {
    const now = new Date().toISOString();
    this.db.run('DELETE FROM task_files WHERE id = ? AND task_id = ?', [fileId, taskId]);
    this.db.run('UPDATE tasks SET updated_at = ? WHERE id = ?', [now, taskId]);
    this.persist();
  }

  getTaskRecordById(taskId: string): AssignmentTask | null {
    const rows = this.queryAll<Record<string, unknown>>('SELECT * FROM tasks WHERE id = ?', [taskId]);
    return rows[0] ? this.mapTaskRow(rows[0]) : null;
  }

  listTasksWithFiles(workspaceRoot: string): TaskWithFiles[] {
    const taskRows = this.queryAll<Record<string, unknown>>('SELECT * FROM tasks');
    const fileRows = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM task_files ORDER BY is_primary DESC, created_at ASC'
    );

    const filesByTask = new Map<string, ManagedFileRecord[]>();
    for (const row of fileRows) {
      const mapped = this.mapFileRow(row);
      const list = filesByTask.get(mapped.taskId) ?? [];
      list.push(mapped);
      filesByTask.set(mapped.taskId, list);
    }

    return taskRows.map((row) => {
      const task = this.mapTaskRow(row);
      return {
        ...task,
        files: filesByTask.get(task.id) ?? [],
        absoluteTaskDir: path.join(workspaceRoot, ...task.relativeTaskDir.split('/'))
      };
    });
  }

  getTaskWithFiles(taskId: string, workspaceRoot: string): TaskWithFiles | null {
    const task = this.getTaskRecordById(taskId);
    if (!task) return null;
    const fileRows = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM task_files WHERE task_id = ? ORDER BY is_primary DESC, created_at ASC',
      [taskId]
    );
    return {
      ...task,
      files: fileRows.map((r) => this.mapFileRow(r)),
      absoluteTaskDir: path.join(workspaceRoot, ...task.relativeTaskDir.split('/'))
    };
  }

  hasKnownSnifferFile(sourcePath: string, fileHash: string): boolean {
    const rows = this.queryAll<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM sniffer_events WHERE source_path = ? AND file_hash = ?',
      [sourcePath, fileHash]
    );
    return Number(rows[0]?.cnt ?? 0) > 0;
  }

  insertSnifferEvent(item: SnifferEventItem): void {
    this.db.run(
      `INSERT INTO sniffer_events (
        id, source_path, file_name, extension, size_bytes, file_hash,
        detected_at, status, suggested_course, suggested_experiment,
        suggested_role, matched_reasons_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        item.sourcePath,
        item.fileName,
        item.extension,
        item.sizeBytes,
        item.fileHash,
        item.detectedAt,
        item.status,
        item.suggestedCourse,
        item.suggestedExperiment,
        item.suggestedRole,
        JSON.stringify(item.matchedReasons)
      ]
    );
    this.persist();
  }

  getSnifferEventById(eventId: string): SnifferEventItem | null {
    const rows = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM sniffer_events WHERE id = ?',
      [eventId]
    );
    return rows[0] ? this.mapSnifferRow(rows[0]) : null;
  }

  listPendingSnifferEvents(): SnifferEventItem[] {
    const rows = this.queryAll<Record<string, unknown>>(
      "SELECT * FROM sniffer_events WHERE status = 'pending' ORDER BY detected_at DESC"
    );
    return rows.map((r) => this.mapSnifferRow(r));
  }

  updateSnifferEventStatus(eventId: string, status: 'pending' | 'accepted' | 'ignored'): void {
    this.db.run('UPDATE sniffer_events SET status = ? WHERE id = ?', [status, eventId]);
    this.persist();
  }

  ignoreAllPendingSnifferEvents(): void {
    this.db.run("UPDATE sniffer_events SET status = 'ignored' WHERE status = 'pending'");
    this.persist();
  }

  hasNotificationSent(taskId: string, thresholdHours: number): boolean {
    const rows = this.queryAll<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM notification_logs WHERE task_id = ? AND threshold_hours = ?',
      [taskId, thresholdHours]
    );
    return Number(rows[0]?.cnt ?? 0) > 0;
  }

  markNotificationSent(taskId: string, thresholdHours: number): void {
    this.db.run(
      'INSERT INTO notification_logs (id, task_id, threshold_hours, sent_at) VALUES (?, ?, ?, ?)',
      [crypto.randomUUID(), taskId, thresholdHours, new Date().toISOString()]
    );
    this.persist();
  }

  close(): void {
    this.db.close();
  }

  private mapTaskRow(row: Record<string, unknown>): AssignmentTask {
    return {
      id: String(row.id),
      semester: String(row.semester),
      courseName: String(row.course_name),
      experimentLabel: String(row.experiment_label),
      deadline: String(row.deadline),
      status: String(row.status) as TaskStatus,
      relativeTaskDir: String(row.relative_task_dir),
      notes: String(row.notes ?? ''),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    };
  }

  private mapFileRow(row: Record<string, unknown>): ManagedFileRecord {
    return {
      id: String(row.id),
      taskId: String(row.task_id),
      role: String(row.role) as ManagedFileRecord['role'],
      originalName: String(row.original_name),
      relativePath: String(row.relative_path),
      extension: String(row.extension),
      sizeBytes: Number(row.size_bytes ?? 0),
      isFromArchive: Number(row.is_from_archive) === 1,
      isPrimary: Number(row.is_primary) === 1,
      lastOpenedAt: row.last_opened_at ? String(row.last_opened_at) : null,
      createdAt: String(row.created_at)
    };
  }

  private mapSnifferRow(row: Record<string, unknown>): SnifferEventItem {
    let reasons: string[] = [];
    try {
      reasons = JSON.parse(String(row.matched_reasons_json ?? '[]')) as string[];
    } catch {
      reasons = [];
    }
    return {
      id: String(row.id),
      sourcePath: String(row.source_path),
      fileName: String(row.file_name),
      extension: String(row.extension),
      sizeBytes: Number(row.size_bytes ?? 0),
      fileHash: String(row.file_hash),
      detectedAt: String(row.detected_at),
      status: String(row.status) as SnifferEventItem['status'],
      suggestedCourse: String(row.suggested_course ?? ''),
      suggestedExperiment: String(row.suggested_experiment ?? ''),
      suggestedRole: (String(row.suggested_role) === 'material' ? 'material' : 'source'),
      matchedReasons: reasons
    };
  }
}
