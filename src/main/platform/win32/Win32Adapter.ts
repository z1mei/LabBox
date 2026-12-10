import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type Electron from 'electron';
import type { WeChatPathCandidate } from '@shared/index';
import type { IPlatformAdapter, TrayIconConfig } from '../IPlatformAdapter';

const execFileAsync = promisify(execFile);

const WIN_TRAY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
  <rect x="2" y="2" width="28" height="28" rx="8" fill="#0B57D0"/>
  <path d="M9 10h14v3H9zm0 5h14v3H9zm0 5h9v3H9z" fill="#FFFFFF"/>
</svg>`;

const SKIP_ACCOUNT_DIRS = new Set(['all users', 'all_users', 'applet', 'backup', 'wmpf']);

export function createWinSvgDataUrl(): string {
  return `data:image/svg+xml;base64,${Buffer.from(WIN_TRAY_SVG, 'utf8').toString('base64')}`;
}

export class Win32Adapter implements IPlatformAdapter {
  readonly os = 'win32' as const;

  getDefaultWorkspaceRoot(): string {
    return path.join(os.homedir(), 'Documents', 'LabBox');
  }

  async detectWeChatDirectories(): Promise<WeChatPathCandidate[]> {
    const candidates: WeChatPathCandidate[] = [];
    const seen = new Set<string>();

    const pushUnique = (targetPath: string, label: string): void => {
      const normalized = path.normalize(targetPath);
      if (seen.has(normalized.toLowerCase())) return;
      seen.add(normalized.toLowerCase());
      candidates.push({
        path: normalized,
        label,
        exists: fs.existsSync(normalized)
      });
    };

    // 1. 读取新版微信 4.0 (%APPDATA%\Tencent\xwechat\...\*.ini) 中保存的自定义数据根目录
    for (const base of this.readXWeChatIniPaths()) {
      this.expandAnyWeChatRoot(base, '新版微信配置目录', pushUnique);
    }

    // 2. 查询 Windows 注册表 (Weixin / WeChat / xwechat)
    for (const base of await this.queryRegistryWeChatPaths()) {
      this.expandAnyWeChatRoot(base, '注册表微信目录', pushUnique);
    }

    // 3. 扫描默认 Documents 目录
    const docsDir = path.join(os.homedir(), 'Documents');
    this.expandAnyWeChatRoot(path.join(docsDir, 'xwechat_files'), '新版微信默认目录', pushUnique);
    this.expandAnyWeChatRoot(path.join(docsDir, 'WeChat Files'), '旧版微信默认目录', pushUnique);

    return candidates;
  }

  /**
   * 当用户手动选中上层目录（如 E:\program\xwechat_files 或账号目录）时，
   * 自动向下一级精准定位到实际的 msg\file 或 FileStorage\File 目录。
   */
  resolveWeChatInputPath(inputPath: string): WeChatPathCandidate[] {
    const cleaned = inputPath.trim().replace(/^["']+|["']+$/g, '');
    if (!cleaned) {
      return [];
    }
    const normalized = path.normalize(cleaned);
    if (!fs.existsSync(normalized)) {
      return [{ path: normalized, label: '目录不存在', exists: false }];
    }

    const candidates: WeChatPathCandidate[] = [];
    const seen = new Set<string>();
    const pushUnique = (targetPath: string, label: string): void => {
      const norm = path.normalize(targetPath);
      if (seen.has(norm.toLowerCase())) return;
      seen.add(norm.toLowerCase());
      candidates.push({ path: norm, label, exists: fs.existsSync(norm) });
    };

    this.expandAnyWeChatRoot(normalized, '已定位微信目录', pushUnique);

    if (candidates.length === 0) {
      pushUnique(normalized, '自定义监听目录');
    }
    return candidates;
  }

  private expandAnyWeChatRoot(
    dirPath: string,
    labelPrefix: string,
    addCandidate: (target: string, label: string) => void
  ): void {
    if (!fs.existsSync(dirPath)) return;

    const lower = dirPath.toLowerCase().replace(/[\\/]+$/, '');
    // 如果用户从「在文件夹中显示」复制了月份子目录（如 ...\msg\file\2026-12），自动退回上一级 file 目录
    const parentDir = path.dirname(dirPath);
    const parentLower = parentDir.toLowerCase().replace(/[\\/]+$/, '');
    if (
      /^\d{4}-\d{2}$/.test(path.basename(dirPath)) &&
      (parentLower.endsWith('\\msg\\file') || parentLower.endsWith('\\filestorage\\file'))
    ) {
      addCandidate(parentDir, `${labelPrefix} (已自动定位到上级文件目录)`);
      return;
    }

    // 如果本身就已经是 ...\msg\file 或 ...\FileStorage\File，直接收录
    if (lower.endsWith('\\msg\\file') || lower.endsWith('\\filestorage\\file')) {
      addCandidate(dirPath, `${labelPrefix}`);
      return;
    }

    // 如果选到了 ...\msg 目录，检查其下 file\
    const directMsgFile = path.join(dirPath, 'file');
    if (lower.endsWith('\\msg') && fs.existsSync(directMsgFile)) {
      addCandidate(directMsgFile, `${labelPrefix} (msg\\file)`);
      return;
    }

    // 如果选到了账号根目录（wxid_xxx），直接查找其下的 msg\file 或 FileStorage\File
    const accountMsgFile = path.join(dirPath, 'msg', 'file');
    if (fs.existsSync(accountMsgFile)) {
      addCandidate(accountMsgFile, `${labelPrefix} · ${path.basename(dirPath)} (msg\\file)`);
      return;
    }
    const accountStorageFile = path.join(dirPath, 'FileStorage', 'File');
    if (fs.existsSync(accountStorageFile)) {
      addCandidate(
        accountStorageFile,
        `${labelPrefix} · ${path.basename(dirPath)} (FileStorage\\File)`
      );
      return;
    }

    // 如果选到了父目录（如 E:\program），下探一层 xwechat_files / WeChat Files
    const subXWechat = path.join(dirPath, 'xwechat_files');
    if (fs.existsSync(subXWechat)) {
      this.expandAccountContainer(subXWechat, '新版微信', addCandidate);
    }
    const subWeChatFiles = path.join(dirPath, 'WeChat Files');
    if (fs.existsSync(subWeChatFiles)) {
      this.expandAccountContainer(subWeChatFiles, '旧版微信', addCandidate);
    }

    // 若本身就是 xwechat_files 或 WeChat Files 容器目录，遍历其中的账号目录
    this.expandAccountContainer(dirPath, labelPrefix, addCandidate);
  }

  private expandAccountContainer(
    baseDir: string,
    labelPrefix: string,
    addCandidate: (target: string, label: string) => void
  ): void {
    try {
      const entries = fs.readdirSync(baseDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (SKIP_ACCOUNT_DIRS.has(entry.name.toLowerCase())) continue;

        const msgFileDir = path.join(baseDir, entry.name, 'msg', 'file');
        if (fs.existsSync(msgFileDir)) {
          addCandidate(msgFileDir, `${labelPrefix} · ${entry.name} (msg\\file)`);
          continue;
        }

        const fileStorageDir = path.join(baseDir, entry.name, 'FileStorage', 'File');
        if (fs.existsSync(fileStorageDir)) {
          addCandidate(fileStorageDir, `${labelPrefix} · ${entry.name} (FileStorage\\File)`);
        }
      }
    } catch {
      // 忽略无权访问的子目录
    }
  }

  private readXWeChatIniPaths(): string[] {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    const configDirs = [
      path.join(appData, 'Tencent', 'xwechat', 'All Users', 'config'),
      path.join(appData, 'Tencent', 'xwechat', 'config')
    ];
    const results: string[] = [];

    for (const dir of configDirs) {
      if (!fs.existsSync(dir)) continue;
      try {
        for (const file of fs.readdirSync(dir)) {
          if (!file.toLowerCase().endsWith('.ini')) continue;
          const content = fs.readFileSync(path.join(dir, file), 'utf8').trim();
          // 部分 ini 文件直接存储单行路径（如 "E:\program"），或 key=path 格式
          for (const line of content.split(/\r?\n/)) {
            const cleaned = line.replace(/^[^=]+=/, '').trim();
            if (/^[A-Za-z]:\\/.test(cleaned) && fs.existsSync(cleaned)) {
              results.push(cleaned);
            }
          }
        }
      } catch {
        // 忽略读取异常
      }
    }

    return results;
  }

  private async queryRegistryWeChatPaths(): Promise<string[]> {
    const queries: Array<{ key: string; value: string }> = [
      { key: 'HKCU\\Software\\Tencent\\Weixin', value: 'OldFileSavePath' },
      { key: 'HKCU\\Software\\Tencent\\WeChat', value: 'FileSavePath' },
      { key: 'HKCU\\Software\\Tencent\\xwechat', value: 'FileSavePath' }
    ];
    const results: string[] = [];

    for (const q of queries) {
      try {
        const { stdout } = await execFileAsync('reg.exe', ['query', q.key, '/v', q.value], {
          timeout: 1500
        });
        const match = stdout.match(new RegExp(`${q.value}\\s+REG_\\w+\\s+(.+)`, 'i'));
        if (match?.[1]) {
          const raw = match[1].trim();
          if (raw && raw !== 'MyDocument:') {
            results.push(raw);
            results.push(path.dirname(raw));
          }
        }
      } catch {
        // 忽略缺失项
      }
    }

    return results;
  }

  createTrayIcon(nativeImage: typeof Electron.nativeImage): TrayIconConfig {
    const candidates = [
      path.join(__dirname, '../../resources/icon.png'),
      path.join(process.cwd(), 'resources', 'icon.png')
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        const loaded = nativeImage.createFromPath(candidate);
        if (!loaded.isEmpty()) {
          return {
            icon: loaded.resize({ width: 16, height: 16, quality: 'best' }),
            tooltip: 'LabBox 作业管家（后台监听运行中）'
          };
        }
      }
    }
    const icon = nativeImage.createFromDataURL(createWinSvgDataUrl()).resize({
      width: 16,
      height: 16
    });
    return {
      icon,
      tooltip: 'LabBox 作业管家（后台监听运行中）'
    };
  }

  getWindowOptions(): Partial<Electron.BrowserWindowConstructorOptions> {
    return {
      titleBarStyle: 'default',
      autoHideMenuBar: true
    };
  }

  shouldQuitOnAllWindowsClosed(): boolean {
    return false;
  }
}
