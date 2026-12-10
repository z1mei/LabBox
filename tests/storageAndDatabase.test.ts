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
  it('imports directly into task folder, auto-extracts GBK zip safely, and edits in place', async () => {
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

    // 验证直接解压到任务目录（无 source/ 与 work/ 分离），并拦截 Zip Slip，同时按学号+姓名+实验几重命名主文档
    expect(fs.existsSync(path.join(imported.absoluteTaskDir, 'source'))).toBe(false);
    expect(fs.existsSync(path.join(imported.absoluteTaskDir, 'work'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'evil.txt'))).toBe(false);

    const fileNames = imported.files.map((f) => f.originalName);
    expect(fileNames).toContain('20240101张三实验三.docx');
    expect(fileNames).toContain('guide.pdf');
    expect(fileNames).toContain('微机原理课件.pptx');
    expect(fileNames).toContain('starter.asm');
    expect(fileNames).toContain('main.c');

    const primaryDoc = imported.files.find((f) => f.isPrimary)!;
    expect(primaryDoc.role).toBe('work');
    expect(primaryDoc.originalName).toBe('20240101张三实验三.docx');
    expect(fs.existsSync(path.join(imported.absoluteTaskDir, primaryDoc.relativePath))).toBe(true);

    const asmRecord = imported.files.find((f) => f.originalName === 'starter.asm')!;
    expect(asmRecord.role).toBe('material');

    // 验证开始写作业：直接打开导入后的主文档，不额外生成副本
    const startRes = await appService.startOrContinueWork(imported.id);
    expect(startRes.createdNewFile).toBe(false);
    expect(startRes.openedFile.id).toBe(primaryDoc.id);
    expect(startRes.openedFile.originalName).toBe('20240101张三实验三.docx');
    expect(startRes.task.status).toBe('in_progress');
    expect(openedPaths.length).toBe(1);
    expect(openedPaths[0]).toBe(path.join(imported.absoluteTaskDir, primaryDoc.relativePath));

    // 验证直接打开配套源码修改（同目录原件编辑）
    await appService.openManagedFile(imported.id, asmRecord.id);
    expect(openedPaths.length).toBe(2);
    expect(fs.existsSync(path.join(imported.absoluteTaskDir, asmRecord.relativePath))).toBe(true);

    // 验证单独导入 PDF 文件时也直接放进任务目录按学号+姓名+实验几命名，不新建重复副本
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
    expect(pdfStart.createdNewFile).toBe(false);
    expect(pdfStart.openedFile.extension).toBe('.pdf');
    expect(pdfStart.openedFile.originalName).toBe('20240101张三实验一.pdf');
    expect(fs.existsSync(path.join(pdfTask.absoluteTaskDir, '20240101张三实验一.pdf'))).toBe(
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

    // 验证文件角色切换（主作业文档 <-> 材料）与单文件删除
    const guideRecord = imported.files.find((f) => f.originalName === 'guide.pdf')!;
    const switchedPrimary = appService.setTaskFileRole(imported.id, guideRecord.id, 'primary_work');
    expect(switchedPrimary.files.find((f) => f.id === guideRecord.id)?.isPrimary).toBe(true);
    expect(switchedPrimary.files.find((f) => f.id === guideRecord.id)?.role).toBe('work');
    expect(switchedPrimary.files.find((f) => f.id === primaryDoc.id)?.isPrimary).toBe(false);
    expect(switchedPrimary.files.find((f) => f.id === primaryDoc.id)?.role).toBe('material');

    const mainCRecord = switchedPrimary.files.find((f) => f.originalName === 'main.c')!;
    const afterDelete = appService.deleteTaskFile(imported.id, mainCRecord.id, true);
    expect(afterDelete.files.some((f) => f.id === mainCRecord.id)).toBe(false);
    expect(fs.existsSync(path.join(imported.absoluteTaskDir, mainCRecord.relativePath))).toBe(false);

    db.close();
  });
});
