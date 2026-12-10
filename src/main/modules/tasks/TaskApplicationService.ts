import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildRelativeTaskDir,
  getLowerExtension,
  normalizePosixPath,
  sortTasksByDeadline,
  type AcceptSnifferInput,
  type AppSettings,
  type AssignmentTask,
  type AttachFilesInput,
  type EditableFileCategory,
  type ImportTaskInput,
  type ManagedFileRecord,
  type StartWorkResult,
  type TaskWithFiles,
  type UpdateTaskInput
} from '@shared/index';
import type { DatabaseService } from '../database/DatabaseService';
import type { StorageService } from '../storage/StorageService';

export interface FileOpener {
  openWithDefaultApp(absPath: string): Promise<void>;
  revealInFileManager(absPath: string): void;
}

export class TaskApplicationService {
  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
    private readonly opener: FileOpener
  ) {}

  listTasks(): TaskWithFiles[] {
    const settings = this.db.getSettings();
    const raw = this.db.listTasksWithFiles(settings.workspaceRoot);
    const hydrated = raw.map((t) => ({
      ...t,
      files: this.storage.hydrateMissingFlags(settings.workspaceRoot, t.relativeTaskDir, t.files)
    }));
    return sortTasksByDeadline(hydrated);
  }

  getTaskByIdOrThrow(taskId: string): TaskWithFiles {
    const settings = this.db.getSettings();
    const task = this.db.getTaskWithFiles(taskId, settings.workspaceRoot);
    if (!task) {
      throw new Error(`未找到作业记录：${taskId}`);
    }
    return {
      ...task,
      files: this.storage.hydrateMissingFlags(settings.workspaceRoot, task.relativeTaskDir, task.files)
    };
  }

  importTask(input: ImportTaskInput): TaskWithFiles {
    if (!input.filePaths || input.filePaths.length === 0) {
      throw new Error('请至少选择一个实验报告或资料文件');
    }
    const settings = this.db.getSettings();
    const now = new Date().toISOString();
    const baseRelDir = buildRelativeTaskDir(
      input.semester,
      input.courseName,
      input.experimentLabel
    );
    const uniqueRelDir = this.ensureUniqueRelativeTaskDir(settings.workspaceRoot, baseRelDir);

    const task: AssignmentTask = {
      id: crypto.randomUUID(),
      semester: input.semester.trim(),
      courseName: input.courseName.trim(),
      experimentLabel: input.experimentLabel.trim(),
      deadline: input.deadline,
      status: 'not_started',
      relativeTaskDir: uniqueRelDir,
      notes: input.notes?.trim() ?? '',
      createdAt: now,
      updatedAt: now
    };

    const files = this.storage.importSourceFiles(settings.workspaceRoot, task, input.filePaths, {
      studentId: settings.studentId,
      studentName: settings.studentName
    });
    this.db.insertTask(task, files);
    return this.getTaskByIdOrThrow(task.id);
  }

  updateTask(input: UpdateTaskInput): TaskWithFiles {
    const existing = this.db.getTaskRecordById(input.id);
    if (!existing) {
      throw new Error(`未找到作业记录：${input.id}`);
    }
    const patch: Partial<AssignmentTask> = {};
    if (input.semester !== undefined) patch.semester = input.semester.trim();
    if (input.courseName !== undefined) patch.courseName = input.courseName.trim();
    if (input.experimentLabel !== undefined) patch.experimentLabel = input.experimentLabel.trim();
    if (input.deadline !== undefined) patch.deadline = input.deadline;
    if (input.status !== undefined) patch.status = input.status;
    if (input.notes !== undefined) patch.notes = input.notes;

    this.db.updateTask(input.id, patch);
    return this.getTaskByIdOrThrow(input.id);
  }

  deleteTask(taskId: string, deleteFiles = false): void {
    const existing = this.db.getTaskRecordById(taskId);
    if (!existing) return;
    if (deleteFiles) {
      const settings = this.db.getSettings();
      this.storage.deleteTaskDirectory(settings.workspaceRoot, existing.relativeTaskDir);
    }
    this.db.deleteTask(taskId);
  }

  attachFiles(input: AttachFilesInput): TaskWithFiles {
    const task = this.getTaskByIdOrThrow(input.taskId);
    const settings = this.db.getSettings();
    const hasPrimary = task.files.some((f) => f.isPrimary);
    const records = this.storage.attachFiles(
      settings.workspaceRoot,
      task,
      input.filePaths,
      input.role,
      !hasPrimary
    );
    const nextStatus =
      input.role === 'work' && task.status === 'not_started' ? 'in_progress' : undefined;
    this.db.addTaskFiles(records, nextStatus);
    return this.getTaskByIdOrThrow(task.id);
  }

  setTaskFileRole(
    taskId: string,
    fileId: string,
    category: EditableFileCategory
  ): TaskWithFiles {
    const task = this.getTaskByIdOrThrow(taskId);
    const file = task.files.find((f) => f.id === fileId);
    if (!file) {
      throw new Error('未找到对应文件记录');
    }
    this.db.setTaskFileRole(taskId, fileId, category);
    return this.getTaskByIdOrThrow(taskId);
  }

  deleteTaskFile(taskId: string, fileId: string, deleteFromDisk = true): TaskWithFiles {
    const task = this.getTaskByIdOrThrow(taskId);
    const file = task.files.find((f) => f.id === fileId);
    if (!file) {
      return task;
    }
    if (deleteFromDisk) {
      const stillReferencedElsewhere = task.files.some(
        (other) => other.id !== fileId && other.relativePath === file.relativePath
      );
      if (!stillReferencedElsewhere) {
        const settings = this.db.getSettings();
        this.storage.deleteManagedFile(
          settings.workspaceRoot,
          task.relativeTaskDir,
          file.relativePath
        );
      }
    }
    this.db.deleteTaskFile(taskId, fileId);
    return this.getTaskByIdOrThrow(taskId);
  }

  async openManagedFile(taskId: string, fileId: string): Promise<TaskWithFiles> {
    const task = this.getTaskByIdOrThrow(taskId);
    const file = task.files.find((f) => f.id === fileId);
    if (!file) {
      throw new Error('未找到对应文件记录');
    }
    const settings = this.db.getSettings();
    const absPath = this.storage.resolveManagedFilePath(
      settings.workspaceRoot,
      task.relativeTaskDir,
      file.relativePath
    );
    await this.opener.openWithDefaultApp(absPath);
    this.db.markFileOpened(file.id);
    return this.getTaskByIdOrThrow(taskId);
  }

  async startOrContinueWork(
    taskId: string,
    preferredTemplateFileId?: string
  ): Promise<StartWorkResult> {
    const task = this.getTaskByIdOrThrow(taskId);
    const settings = this.db.getSettings();

    const targetFile = this.pickDirectWorkFile(task, preferredTemplateFileId);
    if (!targetFile) {
      throw new Error('该作业暂无可打开的文件，或文件已从磁盘缺失');
    }

    const absPath = this.storage.resolveManagedFilePath(
      settings.workspaceRoot,
      task.relativeTaskDir,
      targetFile.relativePath
    );
    await this.opener.openWithDefaultApp(absPath);
    this.db.markFileOpened(targetFile.id);
    if (task.status === 'not_started') {
      this.db.updateTask(task.id, { status: 'in_progress' });
    }
    return {
      task: this.getTaskByIdOrThrow(taskId),
      openedFile: targetFile,
      createdNewFile: false
    };
  }

  async copyMaterialToWork(taskId: string, materialFileId: string): Promise<StartWorkResult> {
    const task = this.getTaskByIdOrThrow(taskId);
    const material = task.files.find((f) => f.id === materialFileId);
    if (!material) {
      throw new Error('未找到对应的配套资料文件');
    }
    const settings = this.db.getSettings();
    const { record, absPath } = this.storage.copyMaterialToWork(
      settings.workspaceRoot,
      task,
      material
    );
    const nextStatus = task.status === 'not_started' ? 'in_progress' : undefined;
    this.db.addTaskFiles([record], nextStatus);
    await this.opener.openWithDefaultApp(absPath);

    return {
      task: this.getTaskByIdOrThrow(taskId),
      openedFile: record,
      createdNewFile: true
    };
  }

  revealInExplorer(taskId: string, fileId?: string): void {
    const task = this.getTaskByIdOrThrow(taskId);
    const settings = this.db.getSettings();
    if (fileId) {
      const file = task.files.find((f) => f.id === fileId);
      if (file) {
        const abs = this.storage.resolveManagedFilePath(
          settings.workspaceRoot,
          task.relativeTaskDir,
          file.relativePath
        );
        if (fs.existsSync(abs)) {
          this.opener.revealInFileManager(abs);
          return;
        }
      }
    }
    const taskDir = this.storage.resolveTaskDir(settings.workspaceRoot, task.relativeTaskDir);
    if (!fs.existsSync(taskDir)) {
      fs.mkdirSync(taskDir, { recursive: true });
    }
    this.opener.revealInFileManager(taskDir);
  }

  async openCourseFolder(sampleTaskId: string): Promise<void> {
    const task = this.getTaskByIdOrThrow(sampleTaskId);
    const settings = this.db.getSettings();
    const taskDir = this.storage.resolveTaskDir(settings.workspaceRoot, task.relativeTaskDir);
    const courseDir = path.dirname(taskDir);
    if (!fs.existsSync(courseDir)) {
      fs.mkdirSync(courseDir, { recursive: true });
    }
    await this.opener.openWithDefaultApp(courseDir);
  }

  relinkFile(taskId: string, fileId: string, newLocalPath: string): TaskWithFiles {
    const task = this.getTaskByIdOrThrow(taskId);
    const file = task.files.find((f) => f.id === fileId);
    if (!file) throw new Error('未找到文件记录');
    if (!fs.existsSync(newLocalPath)) throw new Error('所选本地文件不存在');

    const settings = this.db.getSettings();
    const taskDir = this.storage.ensureTaskDirectories(
      settings.workspaceRoot,
      task.relativeTaskDir
    );
    const copiedAbs = this.storage.copyFileWithoutOverwrite(newLocalPath, taskDir);
    const stat = fs.statSync(copiedAbs);
    const fileName = path.basename(copiedAbs);

    this.db.updateFileRecord(fileId, {
      originalName: fileName,
      relativePath: normalizePosixPath(path.relative(taskDir, copiedAbs)),
      extension: getLowerExtension(fileName),
      sizeBytes: stat.size
    });

    return this.getTaskByIdOrThrow(taskId);
  }

  acceptSnifferEvent(input: AcceptSnifferInput): TaskWithFiles {
    const event = this.db.getSnifferEventById(input.eventId);
    if (!event) {
      throw new Error('未找到嗅探记录');
    }
    if (!fs.existsSync(event.sourcePath)) {
      throw new Error(`原文件已被移动或删除：${event.sourcePath}`);
    }

    const settings: AppSettings = this.db.getSettings();
    let resultTask: TaskWithFiles;

    if (input.mode === 'attach_material' && input.targetTaskId) {
      resultTask = this.attachFiles({
        taskId: input.targetTaskId,
        filePaths: [event.sourcePath],
        role: 'material'
      });
    } else {
      resultTask = this.importTask({
        filePaths: [event.sourcePath],
        semester: input.semester || settings.currentSemester,
        courseName: input.courseName || event.suggestedCourse || '未分类课程',
        experimentLabel: input.experimentLabel || event.suggestedExperiment || event.fileName,
        deadline: input.deadline || new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString()
      });
    }

    this.db.updateSnifferEventStatus(event.id, 'accepted');
    return resultTask;
  }

  private pickDirectWorkFile(
    task: TaskWithFiles,
    preferredFileId?: string
  ): ManagedFileRecord | undefined {
    const activeFiles = task.files.filter((f) => !f.missing);
    if (preferredFileId) {
      const exact = activeFiles.find((f) => f.id === preferredFileId);
      if (exact) return exact;
    }
    const primaryFirst = activeFiles.find((f) => f.isPrimary);
    if (primaryFirst) return primaryFirst;
    const workFiles = activeFiles.filter((f) => f.role === 'work');
    if (workFiles.length > 0) {
      return workFiles[0];
    }
    // 兼容早期版本导入的 source/ 记录
    const sourceDoc = activeFiles.find((f) => f.role === 'source' && f.extension !== '.zip');
    if (sourceDoc) return sourceDoc;
    return activeFiles[0];
  }

  private ensureUniqueRelativeTaskDir(workspaceRoot: string, baseRelDir: string): string {
    let candidate = baseRelDir;
    let index = 2;
    while (fs.existsSync(this.storage.resolveTaskDir(workspaceRoot, candidate))) {
      candidate = `${baseRelDir}_${index}`;
      index += 1;
    }
    return candidate;
  }
}
