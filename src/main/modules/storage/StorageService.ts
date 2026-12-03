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
    fs.mkdirSync(path.join(taskDir, 'source'), { recursive: true });
    fs.mkdirSync(path.join(taskDir, 'work'), { recursive: true });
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

  /**
   * 导入作业源文件：
   * 1. 复制文件至 source/（永不覆盖原文件、不删除原位置）；
   * 2. 若为 .zip，自动安全解压至 source/extracted/ 并索引内部 docx/pdf 及 ppt/asm/c 等全部实验资料。
   */
  importSourceFiles(
    workspaceRoot: string,
    task: AssignmentTask,
    sourcePaths: string[]
  ): ManagedFileRecord[] {
    const taskDir = this.ensureTaskDirectories(workspaceRoot, task.relativeTaskDir);
    const sourceDir = path.join(taskDir, 'source');
    const createdFiles: ManagedFileRecord[] = [];
    const now = new Date().toISOString();

    for (let index = 0; index < sourcePaths.length; index++) {
      const srcPath = sourcePaths[index];
      if (!fs.existsSync(srcPath)) {
        throw new Error(`找不到源文件：${srcPath}`);
      }
      const stat = fs.statSync(srcPath);
      if (!stat.isFile()) continue;

      const copiedAbs = this.copyFileWithoutOverwrite(srcPath, sourceDir);
      const copiedName = path.basename(copiedAbs);
      const ext = getLowerExtension(copiedName);
      const relPath = normalizePosixPath(path.relative(taskDir, copiedAbs));

      if (ext === '.zip') {
        const zipBase = sanitizeSegment(copiedName.slice(0, -ext.length), 'archive');
        const extractRoot = this.resolveUniqueDirectory(path.join(sourceDir, 'extracted'), zipBase);
        const extracted = this.extractZipSafely(copiedAbs, extractRoot, taskDir);

        // 检查解压内容里是否已包含主报告模板/指导书
        const hasExtractedPrimary = extracted.some((f) => PRIMARY_DOC_EXTENSIONS.has(f.extension));

        createdFiles.push({
          id: crypto.randomUUID(),
          taskId: task.id,
          role: 'source',
          originalName: copiedName,
          relativePath: relPath,
          extension: ext,
          sizeBytes: stat.size,
          isFromArchive: false,
          isPrimary: !hasExtractedPrimary && index === 0,
          lastOpenedAt: null,
          createdAt: now
        });

        let markedPrimary = false;
        for (const item of extracted) {
          const isDoc = PRIMARY_DOC_EXTENSIONS.has(item.extension);
          const role: FileRole = isDoc ? 'source' : 'material';
          const shouldBePrimary = !markedPrimary && item.extension === '.docx';
          if (shouldBePrimary) markedPrimary = true;

          createdFiles.push({
            id: crypto.randomUUID(),
            taskId: task.id,
            role,
            originalName: item.originalName,
            relativePath: item.relativePath,
            extension: item.extension,
            sizeBytes: item.sizeBytes,
            isFromArchive: true,
            isPrimary: shouldBePrimary,
            lastOpenedAt: null,
            createdAt: now
          });
        }

        // 若没有 docx，优先把第一个 pdf 设为 primary
        if (!markedPrimary && hasExtractedPrimary) {
          const firstPdf = createdFiles.find(
            (f) => f.isFromArchive && PRIMARY_DOC_EXTENSIONS.has(f.extension)
          );
          if (firstPdf) firstPdf.isPrimary = true;
        }
      } else {
        const isFirstAndOnlyDoc =
          sourcePaths.length === 1 || PRIMARY_DOC_EXTENSIONS.has(ext);
        const role: FileRole = isFirstAndOnlyDoc ? 'source' : 'material';

        createdFiles.push({
          id: crypto.randomUUID(),
          taskId: task.id,
          role,
          originalName: copiedName,
          relativePath: relPath,
          extension: ext,
          sizeBytes: stat.size,
          isFromArchive: false,
          isPrimary: index === 0,
          lastOpenedAt: null,
          createdAt: now
        });
      }
    }

    return createdFiles;
  }

  /**
   * 补充挂载外部资料（放入 source/materials/）或作答文件（放入 work/）
   */
  attachFiles(
    workspaceRoot: string,
    task: AssignmentTask,
    filePaths: string[],
    role: 'material' | 'work'
  ): ManagedFileRecord[] {
    const taskDir = this.ensureTaskDirectories(workspaceRoot, task.relativeTaskDir);
    const targetDir =
      role === 'work' ? path.join(taskDir, 'work') : path.join(taskDir, 'source', 'materials');
    const now = new Date().toISOString();
    const records: ManagedFileRecord[] = [];

    for (let i = 0; i < filePaths.length; i++) {
      const src = filePaths[i];
      if (!fs.existsSync(src)) continue;
      const stat = fs.statSync(src);
      if (!stat.isFile()) continue;

      const copiedAbs = this.copyFileWithoutOverwrite(src, targetDir);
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
        isPrimary: role === 'work' && i === 0,
        lastOpenedAt: null,
        createdAt: now
      });
    }

    return records;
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
   * 在 work/ 中准备可编辑的作答文件：
   * - 不生成空 Word 模板，而是直接将导入的作业文件复制到 work/；
   * - 若已填写学号/姓名，自动将作答版命名为「学号+姓名+实验几」；否则使用「课程_实验」。
   */
  createWorkFileFromTask(
    workspaceRoot: string,
    task: AssignmentTask,
    files: ManagedFileRecord[],
    options?: {
      studentId?: string;
      studentName?: string;
      preferredTemplateFileId?: string;
    }
  ): { record: ManagedFileRecord; absPath: string } {
    const taskDir = this.ensureTaskDirectories(workspaceRoot, task.relativeTaskDir);
    const workDir = path.join(taskDir, 'work');

    const template = this.pickTemplateFile(files, options?.preferredTemplateFileId);
    if (!template) {
      throw new Error('该作业尚未关联源作业文件，无法创建作答副本');
    }

    const templateAbs = this.resolveManagedFilePath(
      workspaceRoot,
      task.relativeTaskDir,
      template.relativePath
    );
    if (!fs.existsSync(templateAbs)) {
      throw new Error(`源作业文件不存在或已缺失：${template.originalName}`);
    }

    const desiredName = this.buildWorkFileName(
      task,
      template.extension,
      options?.studentId,
      options?.studentName
    );
    const createdAbs = this.copyFileWithoutOverwrite(templateAbs, workDir, desiredName);

    const stat = fs.statSync(createdAbs);
    const fileName = path.basename(createdAbs);
    const record: ManagedFileRecord = {
      id: crypto.randomUUID(),
      taskId: task.id,
      role: 'work',
      originalName: fileName,
      relativePath: normalizePosixPath(path.relative(taskDir, createdAbs)),
      extension: template.extension,
      sizeBytes: stat.size,
      isFromArchive: false,
      isPrimary: true,
      lastOpenedAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    return { record, absPath: createdAbs };
  }

  /**
   * 将配套实验源码/课件（如 .asm / .c / .py）复制到 work/ 供修改，保留 source/ 原件不变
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
      throw new Error(`配套资料文件不存在：${materialFile.originalName}`);
    }

    const workDir = path.join(taskDir, 'work');
    const copiedAbs = this.copyFileWithoutOverwrite(srcAbs, workDir, materialFile.originalName);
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

  hydrateMissingFlags(workspaceRoot: string, taskDirRel: string, files: ManagedFileRecord[]): ManagedFileRecord[] {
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

  private pickTemplateFile(
    files: ManagedFileRecord[],
    preferredId?: string
  ): ManagedFileRecord | undefined {
    if (preferredId) {
      const exact = files.find((f) => f.id === preferredId);
      if (exact) return exact;
    }
    const sourceDocx = files.find(
      (f) => f.role === 'source' && (f.extension === '.docx' || f.extension === '.doc')
    );
    if (sourceDocx) return sourceDocx;
    const sourcePdf = files.find((f) => f.role === 'source' && f.extension === '.pdf');
    if (sourcePdf) return sourcePdf;
    const nonZipSource = files.find((f) => f.role === 'source' && f.extension !== '.zip');
    if (nonZipSource) return nonZipSource;
    const firstMaterial = files.find((f) => f.role === 'material');
    if (firstMaterial) return firstMaterial;
    return files.find((f) => f.role === 'source');
  }

  private resolveUniqueDirectory(parentDir: string, folderName: string): string {
    fs.mkdirSync(parentDir, { recursive: true });
    let candidate = path.join(parentDir, folderName);
    let version = 2;
    while (fs.existsSync(candidate)) {
      candidate = path.join(parentDir, `${folderName}_v${version}`);
      version += 1;
    }
    fs.mkdirSync(candidate, { recursive: true });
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

      // 跳过 macOS 打包元数据与系统垃圾文件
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
        continue; // 防止路径穿越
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
        continue; // 二次防护 Zip Slip
      }

      if (entry.isDirectory) {
        fs.mkdirSync(targetAbs, { recursive: true });
        continue;
      }

      fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
      const data = entry.getData();
      fs.writeFileSync(targetAbs, data);

      const fileName = path.basename(targetAbs);
      results.push({
        originalName: fileName,
        relativePath: normalizePosixPath(path.relative(taskDir, targetAbs)),
        extension: getLowerExtension(fileName),
        sizeBytes: data.length
      });
    }

    return results;
  }
}
