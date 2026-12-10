import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DatabaseService } from '@main/modules/database/DatabaseService';
import {
  shouldSkipWeChatDirectory,
  WeChatSnifferService
} from '@main/modules/sniffer/WeChatSnifferService';
import { createPlatformAdapter } from '@main/platform';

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

describe('PlatformAdapter (win32 & darwin foundation)', () => {
  it('provides OS-specific window options and lifecycle rules', () => {
    const win = createPlatformAdapter('win32');
    const mac = createPlatformAdapter('darwin');

    expect(win.os).toBe('win32');
    expect(win.getWindowOptions().titleBarStyle).toBe('default');

    expect(mac.os).toBe('darwin');
    expect(mac.getWindowOptions().titleBarStyle).toBe('hiddenInset');
    expect(mac.shouldQuitOnAllWindowsClosed()).toBe(false);
  });

  it('resolves xwechat_files root down to account msg/file directory', () => {
    const root = makeTempDir('labbox-xwechat-');
    const xwechatRoot = path.join(root, 'xwechat_files');
    const msgFileDir = path.join(xwechatRoot, 'wxid_demo123', 'msg', 'file');
    fs.mkdirSync(path.join(xwechatRoot, 'all_users', 'config'), { recursive: true });
    fs.mkdirSync(path.join(xwechatRoot, 'Backup'), { recursive: true });
    fs.mkdirSync(path.join(msgFileDir, '2026-12'), { recursive: true });

    const win = createPlatformAdapter('win32');
    const resolvedFromRoot = win.resolveWeChatInputPath(xwechatRoot);
    expect(resolvedFromRoot).toHaveLength(1);
    expect(resolvedFromRoot[0].path).toBe(path.normalize(msgFileDir));

    const resolvedFromAccount = win.resolveWeChatInputPath(`"${path.join(xwechatRoot, 'wxid_demo123')}"`);
    expect(resolvedFromAccount).toHaveLength(1);
    expect(resolvedFromAccount[0].path).toBe(path.normalize(msgFileDir));

    const resolvedFromMonth = win.resolveWeChatInputPath(path.join(msgFileDir, '2026-12'));
    expect(resolvedFromMonth).toHaveLength(1);
    expect(resolvedFromMonth[0].path).toBe(path.normalize(msgFileDir));
  });

  it('lists separate account directories when multiple WeChat accounts exist under xwechat_files', () => {
    const root = makeTempDir('labbox-multi-wx-');
    const xwechatRoot = path.join(root, 'xwechat_files');
    const msgA = path.join(xwechatRoot, 'wxid_accountA', 'msg', 'file');
    const msgB = path.join(xwechatRoot, 'wxid_accountB', 'msg', 'file');
    fs.mkdirSync(msgA, { recursive: true });
    fs.mkdirSync(msgB, { recursive: true });

    const win = createPlatformAdapter('win32');
    const resolved = win.resolveWeChatInputPath(xwechatRoot);
    expect(resolved.map((c) => c.path).sort()).toEqual(
      [path.normalize(msgA), path.normalize(msgB)].sort()
    );
  });
});

describe('WeChatSnifferService', () => {
  it('skips expired month folders and scans date-partitioned msg/file folders accurately', async () => {
    const root = makeTempDir('labbox-sniffer-');
    const msgFileDir = path.join(root, 'xwechat_files', 'wxid_demo', 'msg', 'file');
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const currentMonthDir = path.join(msgFileDir, currentMonth);
    const oldMonthDir = path.join(msgFileDir, '2023-06');

    fs.mkdirSync(currentMonthDir, { recursive: true });
    fs.mkdirSync(oldMonthDir, { recursive: true });

    fs.writeFileSync(path.join(currentMonthDir, '数据结构_实验二.c'), 'int main(){}');
    fs.writeFileSync(path.join(currentMonthDir, '微机原理课件.pptx'), 'ppt data');
    fs.writeFileSync(path.join(currentMonthDir, '班级团建照片.jpg'), 'img data');
    fs.writeFileSync(path.join(currentMonthDir, '期末考试通知.docx'), 'notice');
    // 2023-06 历史目录即便有匹配文件名也应跳过不扫描
    fs.writeFileSync(path.join(oldMonthDir, '历史实验一.docx'), 'old file');

    const cutoffMs = Date.now() - 14 * 24 * 3600 * 1000;
    expect(shouldSkipWeChatDirectory('2023-06', cutoffMs)).toBe(true);
    expect(shouldSkipWeChatDirectory(currentMonth, cutoffMs)).toBe(false);
    expect(shouldSkipWeChatDirectory('cache', cutoffMs)).toBe(true);

    const db = await DatabaseService.create(path.join(root, 'labbox.db'), path.join(root, 'ws'));
    db.updateSettings({
      courses: ['微机原理', '数据结构'],
      wechatDirectories: [msgFileDir],
      wechatConfirmed: true,
      snifferEnabled: true
    });

    const sniffer = new WeChatSnifferService(db, () => {});
    const found = sniffer.scanRecentFilesNow(14);
    const names = found.map((f) => f.fileName).sort();
    expect(names).toEqual(['微机原理课件.pptx', '数据结构_实验二.c']);

    // 再次扫描不应重复插入
    expect(sniffer.scanRecentFilesNow(14)).toHaveLength(0);

    await sniffer.stop();
    db.close();
  });

  it('detects both files when two files share identical content or are empty', async () => {
    const root = makeTempDir('labbox-sniffer-multi-');
    const watchDir = path.join(root, 'wechat_msg_file', '2026-12');
    fs.mkdirSync(watchDir, { recursive: true });

    // 两个相同内容的测试文件 + 两个 0 字节空文件
    fs.writeFileSync(path.join(watchDir, '操作系统_实验1.docx'), 'same content');
    fs.writeFileSync(path.join(watchDir, '操作系统_实验2.docx'), 'same content');
    fs.writeFileSync(path.join(watchDir, '数据结构_实验3.c'), '');
    fs.writeFileSync(path.join(watchDir, '数据结构_实验4.c'), '');

    const db = await DatabaseService.create(path.join(root, 'labbox.db'), path.join(root, 'ws'));
    db.updateSettings({
      courses: ['操作系统', '数据结构'],
      wechatDirectories: [path.join(root, 'wechat_msg_file')],
      wechatConfirmed: true,
      snifferEnabled: true
    });

    const sniffer = new WeChatSnifferService(db, () => {});
    const found = sniffer.scanRecentFilesNow(14);
    expect(found.map((f) => f.fileName).sort()).toEqual([
      '操作系统_实验1.docx',
      '操作系统_实验2.docx',
      '数据结构_实验3.c',
      '数据结构_实验4.c'
    ]);

    expect(db.listPendingSnifferEvents()).toHaveLength(4);
    db.ignoreAllPendingSnifferEvents();
    expect(db.listPendingSnifferEvents()).toHaveLength(0);
    // 已全部忽略后，再次扫描不应重复提示
    expect(sniffer.scanRecentFilesNow(14)).toHaveLength(0);

    await sniffer.stop();
    db.close();
  });

  it('captures two files added simultaneously via live chokidar watcher', async () => {
    const root = makeTempDir('labbox-sniffer-live-');
    const watchDir = path.join(root, 'msg_file');
    const monthDir = path.join(watchDir, '2026-12');
    fs.mkdirSync(monthDir, { recursive: true });

    const db = await DatabaseService.create(path.join(root, 'labbox.db'), path.join(root, 'ws'));
    db.updateSettings({
      courses: ['操作系统'],
      wechatDirectories: [watchDir],
      wechatConfirmed: true,
      snifferEnabled: true
    });

    const detectedNames: string[] = [];
    const sniffer = new WeChatSnifferService(db, (item) => {
      detectedNames.push(item.fileName);
    });
    await sniffer.startOrReload();
    // 等待 chokidar initial ready 完成
    await new Promise((r) => setTimeout(r, 300));

    // 同时写入两个文件（且内容相同）
    fs.writeFileSync(path.join(monthDir, '操作系统_实验A.docx'), 'identical');
    fs.writeFileSync(path.join(monthDir, '操作系统_实验B.docx'), 'identical');

    // 等待 awaitWriteFinish (1600ms + poll)
    await new Promise((r) => setTimeout(r, 2500));

    expect(detectedNames.sort()).toEqual(['操作系统_实验A.docx', '操作系统_实验B.docx']);

    await sniffer.stop();
    db.close();
  });
});
