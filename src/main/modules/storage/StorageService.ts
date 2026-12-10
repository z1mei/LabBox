import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip, { type IZipEntry } from 'adm-zip';
import iconv from 'iconv-lite';
import {
  getLowerExtension,
  normalizePosixPath,
  sanitizeFileName,
  sanitizeSegment,
  type AssignmentTask,
  type FileRole,
  type ManagedFileRecord
} from '@shared/index';

const PRIMARY_DOC_EXTENSIONS = new Set(['.docx', '.doc', '.pdf']);

function isValidUtf8Buffer(buf: Buffer): boolean {
  const decoded = buf.toString('utf8');
  return !decoded.includes('\ufffd') && Buffer.from(decoded, 'utf8').equals(buf);
}

/**
 * 解码 Zip 条目文件名：
 * - 若标志位 Bit 11 (0x0800) 置位或本身为严格 UTF-8，按 UTF-8 解码；
 * - 否则按国内 Windows 压缩软件常用的 GBK/CP936 解码，防止中文文件名乱码。
 */
export function decodeZipEntryName(entry: IZipEntry): string {
  const raw = entry.rawEntryName;
  if (!raw || raw.length === 0) {
    return entry.entryName;
  }
  const hasUtf8Flag = (entry.header.flags & 0x0800) !== 0;
  if (isValidUtf8Buffer(raw) || (hasUtf8Flag && !raw.toString('utf8').includes('\ufffd'))) {
    return raw.toString('utf8');
  }
  return iconv.decode(raw, 'gbk');
}

export class StorageService {
  resolveTaskDir(workspaceRoot: string, relativeTaskDir: string): string {
    return path.join(workspaceRoot, ...normalizePosixPath(relativeTaskDir).split('/'));
  }

  resolveManagedFilePath(
    workspaceRoot: string,
    relativeTaskDir: string,
    relativeFilePath: string
  ): string {
    return path.join(
      this.resolveTaskDir(workspaceRoot, relativeTaskDir),
      ...normalizePosixPath(relativeFilePath).split('/')
    );
  }

  ensureTaskDirectories(workspaceRoot: string, relativeTaskDir: string): string {
    const taskDir = this.resolveTaskDir(workspaceRoot, relativeTaskDir);
    fs.mkdirSync(taskDir, { recursive: true });
    return taskDir;
  }

  /**
   * 永不覆盖已存在文件：若目标重名则自动追加 _v2 / _v3 后缀
   */
  copyFileWithoutOverwrite(srcPath: string, targetDir: string, desiredName?: string): string {
    fs.mkdirSync(targetDir, { recursive: true });
    const safeName = sanitizeFileName(desiredName ?? path.basename(srcPath));
    const ext = path.extname(safeName);
    const base = ext ? safeName.slice(0, -ext.length) : safeName;

    let candidate = path.join(targetDir, safeName);
    let version = 2;
    while (fs.existsSync(candidate)) {
      candidate = path.join(targetDir, `${base}_v${version}${ext}`);
      version += 1;
    }

    fs.copyFileSync(srcPath, candidate);
    return candidate;
  }

  buildWorkFileName(
    task: AssignmentTask,
    extension: string,
    studentId?: string,
    studentName?: string
  ): string {
    const sid = studentId?.trim() ?? '';
    const sname = studentName?.trim() ?? '';
    const ext = extension.startsWith('.') ? extension : extension ? `.${extension}` : '';
    const base =
      sid || sname
        ? `${sid}${sname}${task.experimentLabel}`
        : `${task.courseName}_${task.experimentLabel}`;
    return sanitizeFileName(`${base}${ext}`);
  }

  /**
   * 导入作业文件：
   * - 不再区分 source/ 与 work/ 留存源文件，直接放入任务目录中供编辑；
   * - 若填写了学号或姓名，自动将主作业文档重命名为「学号+姓名+实验几」；
   * - 若为 .zip，直接安全解压到任务目录中并索引内部文档与配套资料。
   */
  importSourceFiles(
    workspaceRoot: string,
    task: AssignmentTask,
    sourcePaths: string[],
    studentOptions?: { studentId?: string; studentName?: string }
  ): ManagedFileRecord[] {
    const taskDir = this.ensureTaskDirectories(workspaceRoot, task.relativeTaskDir);
    const createdFiles: ManagedFileRecord[] = [];
    const now = new Date().toISOString();
    const hasStudentIdentity = Boolean(
      studentOptions?.studentId?.trim() || studentOptions?.studentName?.trim()
    );

    for (let index = 0; index < sourcePaths.length; index++) {
      const srcPath = sourcePaths[index];
      if (!fs.existsSync(srcPath)) {
        throw new Error(`找不到文件：${srcPath}`);
      }
      const stat = fs.statSync(srcPath);
      if (!stat.isFile()) continue;

      const ext = getLowerExtension(path.basename(srcPath));

      if (ext === '.zip') {
        const extracted = this.extractZipSafely(srcPath, taskDir, taskDir);
        if (extracted.length === 0) {
          // 空压缩包兜底保留原文件
          const copiedAbs = this.copyFileWithoutOverwrite(srcPath, taskDir);
          const copiedName = path.basename(copiedAbs);
          createdFiles.push({
            id: crypto.randomUUID(),
            taskId: task.id,
            role: 'work',
            originalName: copiedName,
            relativePath: normalizePosixPath(path.relative(taskDir, copiedAbs)),
            extension: ext,
            sizeBytes: stat.size,
            isFromArchive: false,
            isPrimary: createdFiles.every((f) => !f.isPrimary),
            lastOpenedAt: null,
            createdAt: now
          });
          continue;
        }

        // 挑选压缩包内主作答文档（优先 docx/doc，其次 pdf）
        const primaryCandidate =
          extracted.find((item) => item.extension === '.docx' || item.extension === '.doc') ??
          extracted.find((item) => item.extension === '.pdf') ??
          extracted[0];

        for (const item of extracted) {
          const isPrimaryItem = item === primaryCandidate && createdFiles.every((f) => !f.isPrimary);
          let finalRelPath = item.relativePath;
          let finalName = item.originalName;

          if (isPrimaryItem && hasStudentIdentity && PRIMARY_DOC_EXTENSIONS.has(item.extension)) {
            const renamed = this.renameFileSafely(
              this.resolveManagedFilePath(workspaceRoot, task.relativeTaskDir, item.relativePath),
              this.buildWorkFileName(
                task,
                item.extension,
                studentOptions?.studentId,
                studentOptions?.studentName
              )
            );
            finalName = path.basename(renamed);
            finalRelPath = normalizePosixPath(path.relative(taskDir, renamed));
          }

          createdFiles.push({
            id: crypto.randomUUID(),
            taskId: task.id,
            role: isPrimaryItem ? 'work' : 'material',
            originalName: finalName,
            relativePath: finalRelPath,
            extension: item.extension,
            sizeBytes: item.sizeBytes,
            isFromArchive: true,
            isPrimary: isPrimaryItem,
            lastOpenedAt: null,
            createdAt: now
          });
        }
      } else {
        const shouldBePrimary =
          createdFiles.every((f) => !f.isPrimary) &&
          (sourcePaths.length === 1 || PRIMARY_DOC_EXTENSIONS.has(ext) || index === 0);

        const desiredName =
          shouldBePrimary && hasStudentIdentity && PRIMARY_DOC_EXTENSIONS.has(ext)
            ? this.buildWorkFileName(
                task,
                ext,
                studentOptions?.studentId,
                studentOptions?.studentName
              )
            : undefined;

        const copiedAbs = this.copyFileWithoutOverwrite(srcPath, taskDir, desiredName);
        const copiedName = path.basename(copiedAbs);
        const role: FileRole = shouldBePrimary ? 'work' : 'material';

        createdFiles.push({
          id: crypto.randomUUID(),
          taskId: task.id,
          role,
          originalName: copiedName,
          relativePath: normalizePosixPath(path.relative(taskDir, copiedAbs)),
          extension: ext,
          sizeBytes: stat.size,
          isFromArchive: false,
          isPrimary: shouldBePrimary,
          lastOpenedAt: null,
          createdAt: now
        });
      }
    }

    return createdFiles;
  }

  /**
   * 补充添加文件或配套资料到任务目录
   */
  attachFiles(
    workspaceRoot: string,
    task: AssignmentTask,
    filePaths: string[],
    role: 'material' | 'work',
    allowMakePrimary = true
  ): ManagedFileRecord[] {
    const taskDir = this.ensureTaskDirectories(workspaceRoot, task.relativeTaskDir);
    const now = new Date().toISOString();
    const records: ManagedFileRecord[] = [];

    for (let i = 0; i < filePaths.length; i++) {
      const src = filePaths[i];
      if (!fs.existsSync(src)) continue;
      const stat = fs.statSync(src);
      if (!stat.isFile()) continue;

      const copiedAbs = this.copyFileWithoutOverwrite(src, taskDir);
      const copiedName = path.basename(copiedAbs);
      const ext = getLowerExtension(copiedName);
      records.push({
        id: crypto.randomUUID(),
        taskId: task.id,
        role,
        originalName: copiedName,
        relativePath: normalizePosixPath(path.relative(taskDir, copiedAbs)),
        extension: ext,
        sizeBytes: stat.size,
        isFromArchive: false,
        isPrimary: allowMakePrimary && role === 'work' && i === 0,
        lastOpenedAt: null,
        createdAt: now
      });
    }

    return records;
  }

  /**
   * 兼容旧版本调用或复制材料到同级目录
   */
  copyMaterialToWork(
    workspaceRoot: string,
    task: AssignmentTask,
    materialFile: ManagedFileRecord
  ): { record: ManagedFileRecord; absPath: string } {
    const taskDir = this.ensureTaskDirectories(workspaceRoot, task.relativeTaskDir);
    const srcAbs = this.resolveManagedFilePath(
      workspaceRoot,
      task.relativeTaskDir,
      materialFile.relativePath
    );
    if (!fs.existsSync(srcAbs)) {
      throw new Error(`文件不存在：${materialFile.originalName}`);
    }

    const copiedAbs = this.copyFileWithoutOverwrite(srcAbs, taskDir, materialFile.originalName);
    const stat = fs.statSync(copiedAbs);
    const copiedName = path.basename(copiedAbs);

    const record: ManagedFileRecord = {
      id: crypto.randomUUID(),
      taskId: task.id,
      role: 'work',
      originalName: copiedName,
      relativePath: normalizePosixPath(path.relative(taskDir, copiedAbs)),
      extension: materialFile.extension,
      sizeBytes: stat.size,
      isFromArchive: false,
      isPrimary: false,
      lastOpenedAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    return { record, absPath: copiedAbs };
  }

  hydrateMissingFlags(
    workspaceRoot: string,
    taskDirRel: string,
    files: ManagedFileRecord[]
  ): ManagedFileRecord[] {
    return files.map((file) => {
      const abs = this.resolveManagedFilePath(workspaceRoot, taskDirRel, file.relativePath);
      return {
        ...file,
        missing: !fs.existsSync(abs)
      };
    });
  }

  deleteTaskDirectory(workspaceRoot: string, relativeTaskDir: string): void {
    const absDir = this.resolveTaskDir(workspaceRoot, relativeTaskDir);
    if (fs.existsSync(absDir)) {
      fs.rmSync(absDir, { recursive: true, force: true });
    }
  }

  deleteManagedFile(
    workspaceRoot: string,
    relativeTaskDir: string,
    relativeFilePath: string
  ): void {
    const taskDir = path.resolve(this.resolveTaskDir(workspaceRoot, relativeTaskDir));
    const absFile = path.resolve(
      this.resolveManagedFilePath(workspaceRoot, relativeTaskDir, relativeFilePath)
    );
    const rel = path.relative(taskDir, absFile);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      return;
    }
    if (fs.existsSync(absFile) && fs.statSync(absFile).isFile()) {
      fs.rmSync(absFile, { force: true });
    }
  }

  private renameFileSafely(absPath: string, desiredName: string): string {
    const dir = path.dirname(absPath);
    const safeName = sanitizeFileName(desiredName);
    if (path.basename(absPath) === safeName) return absPath;

    const ext = path.extname(safeName);
    const base = ext ? safeName.slice(0, -ext.length) : safeName;
    let candidate = path.join(dir, safeName);
    let version = 2;
    while (fs.existsSync(candidate)) {
      candidate = path.join(dir, `${base}_v${version}${ext}`);
      version += 1;
    }
    fs.renameSync(absPath, candidate);
    return candidate;
  }

  private extractZipSafely(
    zipAbsPath: string,
    extractRoot: string,
    taskDir: string
  ): Array<{
    originalName: string;
    relativePath: string;
    extension: string;
    sizeBytes: number;
  }> {
    const zip = new AdmZip(zipAbsPath);
    const resolvedExtractRoot = path.resolve(extractRoot);
    const results: Array<{
      originalName: string;
      relativePath: string;
      extension: string;
      sizeBytes: number;
    }> = [];

    for (const entry of zip.getEntries()) {
      const decodedName = decodeZipEntryName(entry).replace(/\\/g, '/').replace(/^\/+/, '');
      if (!decodedName) continue;

      if (
        decodedName.startsWith('__MACOSX/') ||
        decodedName.endsWith('/.DS_Store') ||
        decodedName === '.DS_Store' ||
        decodedName.endsWith('/Thumbs.db')
      ) {
        continue;
      }

      const rawSegments = decodedName.split('/').filter((s) => s.length > 0 && s !== '.');
      if (rawSegments.some((s) => s === '..')) {
        continue;
      }

      const sanitizedSegments = rawSegments.map((seg, idx) =>
        idx === rawSegments.length - 1 && !entry.isDirectory
          ? sanitizeFileName(seg)
          : sanitizeSegment(seg)
      );

      const targetAbs = path.resolve(resolvedExtractRoot, ...sanitizedSegments);
      if (
        targetAbs !== resolvedExtractRoot &&
        !targetAbs.startsWith(resolvedExtractRoot + path.sep)
      ) {
        continue;
      }

      if (entry.isDirectory) {
        fs.mkdirSync(targetAbs, { recursive: true });
        continue;
      }

      fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
      const data = entry.getData();
      // 若压缩包内存在同名文件冲突，防覆盖重命名
      let finalTarget = targetAbs;
      if (fs.existsSync(finalTarget)) {
        const ext = path.extname(targetAbs);
        const base = ext ? path.basename(targetAbs, ext) : path.basename(targetAbs);
        let ver = 2;
        while (fs.existsSync(finalTarget)) {
          finalTarget = path.join(path.dirname(targetAbs), `${base}_v${ver}${ext}`);
          ver += 1;
        }
      }
      fs.writeFileSync(finalTarget, data);

      const fileName = path.basename(finalTarget);
      results.push({
        originalName: fileName,
        relativePath: normalizePosixPath(path.relative(taskDir, finalTarget)),
        extension: getLowerExtension(fileName),
        sizeBytes: data.length
      });
    }

    return results;
  }
}
