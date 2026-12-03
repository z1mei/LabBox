import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import iconv from 'iconv-lite';
import { afterEach, describe, expect, it } from 'vitest';
import { DatabaseService, getDefaultSemester } from '@main/modules/database/DatabaseService';
import { StorageService } from '@main/modules/storage/StorageService';
import { TaskApplicationService } from '@main/modules/tasks/TaskApplicationService';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('DatabaseService + StorageService + TaskApplicationService', () => {
  it('preserves source and work separately, auto-extracts GBK zip safely, and copies materials', async () => {
    const root = makeTempDir('labbox-test-');
    const workspaceRoot = path.join(root, 'workspace');
    const stagingDir = path.join(root, 'incoming');
    fs.mkdirSync(stagingDir, { recursive: true });

    // 1. 构造含 GBK 中文名、docx、pdf、pptx、asm、c 与恶意 Zip Slip 条目的测试压缩包
    const zip = new AdmZip({
      decoder: {
        encode: (s: string) => iconv.encode(s, 'gbk'),
        decode: (b: Buffer) => iconv.decode(b, 'gbk'),
        efs: false
      }
    } as unknown as string);
    zip.addFile('guide.pdf', Buffer.from('%PDF-1.4 fake pdf'));
    zip.addFile('template.docx', Buffer.from('fake docx content'));
    zip.addFile('starter.asm', Buffer.from('MOV AX, 1'));
    zip.addFile('main.c', Buffer.from('int main() { return 0; }'));
    zip.addFile('../../evil.txt', Buffer.from('should be blocked'));
    zip.addFile('微机原理课件.pptx', Buffer.from('fake pptx'));

    const zipPath = path.join(stagingDir, '微机原理实验三.zip');
    zip.writeZip(zipPath);

    const db = await DatabaseService.create(path.join(root, 'labbox.db'), workspaceRoot);
    expect(getDefaultSemester(new Date('2026-12-03T12:00:00Z'))).toBe('2026-2027-1');
    expect(getDefaultSemester(new Date('2027-04-01T12:00:00Z'))).toBe('2026-2027-2');

    db.updateSettings({
      studentId: '20240101',
      studentName: '张三'
    });

    const storage = new StorageService();
    const openedPaths: string[] = [];
    const appService = new TaskApplicationService(db, storage, {
      openWithDefaultApp: async (absPath) => {
        openedPaths.push(absPath);
      },
      revealInFileManager: () => {}
    });

    const imported = appService.importTask({
      filePaths: [zipPath],
      semester: '2026-2027-1',
      courseName: '微机原理',
      experimentLabel: '实验三',
      deadline: '2026-12-10T23:59:00Z'
    });

    // 验证目录与文件双保存、压缩包自动解压
    expect(fs.existsSync(path.join(imported.absoluteTaskDir, 'source', '微机原理实验三.zip'))).toBe(
      true
    );
    expect(fs.existsSync(path.join(root, 'evil.txt'))).toBe(false);

    const fileNames = imported.files.map((f) => f.originalName);
    expect(fileNames).toContain('template.docx');
    expect(fileNames).toContain('guide.pdf');
    expect(fileNames).toContain('微机原理课件.pptx');
    expect(fileNames).toContain('starter.asm');
    expect(fileNames).toContain('main.c');

    const asmRecord = imported.files.find((f) => f.originalName === 'starter.asm')!;
    expect(asmRecord.role).toBe('material');

    // 验证开始做作业：复制模板至 work/ 并自动按「学号+姓名+实验几」命名，而不污染 source/
    const startRes = await appService.startOrContinueWork(imported.id);
    expect(startRes.createdNewFile).toBe(true);
    expect(startRes.openedFile.role).toBe('work');
    expect(startRes.openedFile.originalName).toBe('20240101张三实验三.docx');
    expect(startRes.openedFile.relativePath.startsWith('work/')).toBe(true);
    expect(startRes.task.status).toBe('in_progress');
    expect(openedPaths.length).toBe(1);

    // 验证复制配套源码到 work/ 修改
    const matRes = await appService.copyMaterialToWork(imported.id, asmRecord.id);
    expect(matRes.openedFile.role).toBe('work');
    expect(matRes.openedFile.originalName).toBe('starter.asm');
    expect(fs.existsSync(path.join(imported.absoluteTaskDir, 'work', 'starter.asm'))).toBe(true);

    // 验证 PDF 源文件作答版直接复制打开原导入文件（不新建空白 Word），并命名为学号+姓名+实验几
    const pdfPath = path.join(stagingDir, '操作系统实验一指导书.pdf');
    fs.writeFileSync(pdfPath, '%PDF-1.4 mock');
    const pdfTask = appService.importTask({
      filePaths: [pdfPath],
      semester: '2026-2027-1',
      courseName: '操作系统',
      experimentLabel: '实验一',
      deadline: '2026-12-12T23:59:00Z'
    });
    const pdfStart = await appService.startOrContinueWork(pdfTask.id);
    expect(pdfStart.createdNewFile).toBe(true);
    expect(pdfStart.openedFile.extension).toBe('.pdf');
    expect(pdfStart.openedFile.originalName).toBe('20240101张三实验一.pdf');
    expect(fs.existsSync(path.join(pdfTask.absoluteTaskDir, 'work', '20240101张三实验一.pdf'))).toBe(
      true
    );

    // 验证局部字段更新（仅传部分字段不触发 NOT NULL 报错，且保留未修改字段）
    const u1 = appService.updateTask({ id: pdfTask.id, courseName: 'Linux 操作系统' });
    expect(u1.courseName).toBe('Linux 操作系统');
    expect(u1.semester).toBe('2026-2027-1');
    expect(u1.status).toBe('in_progress');

    const u2 = appService.updateTask({
      id: pdfTask.id,
      deadline: '2026-12-15T04:00:00Z',
      notes: '超星平台提交'
    });
    expect(u2.deadline).toBe('2026-12-15T04:00:00Z');
    expect(u2.notes).toBe('超星平台提交');

    const u3 = appService.updateTask({ id: pdfTask.id, status: 'completed' });
    expect(u3.status).toBe('completed');
    expect(u3.courseName).toBe('Linux 操作系统');

    db.close();
  });
});
