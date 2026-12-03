import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Electron from 'electron';
import type { WeChatPathCandidate } from '@shared/index';
import type { IPlatformAdapter, TrayIconConfig } from '../IPlatformAdapter';

const MAC_TRAY_TEMPLATE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22">
  <rect x="3" y="3" width="16" height="16" rx="4" fill="none" stroke="#000000" stroke-width="1.8"/>
  <path d="M6.5 8h9M6.5 11.5h9M6.5 15h5.5" stroke="#000000" stroke-width="1.8" stroke-linecap="round"/>
</svg>`;

export class MacOSAdapter implements IPlatformAdapter {
  readonly os = 'darwin' as const;

  getDefaultWorkspaceRoot(): string {
    return path.join(os.homedir(), 'Documents', 'LabBox');
  }

  async detectWeChatDirectories(): Promise<WeChatPathCandidate[]> {
    const candidates: WeChatPathCandidate[] = [];
    const seen = new Set<string>();

    const addCandidate = (target: string, label: string, requiresPermissionGrant = false): void => {
      if (seen.has(target)) return;
      seen.add(target);
      candidates.push({
        path: target,
        label,
        exists: fs.existsSync(target),
        requiresPermissionGrant
      });
    };

    // 1. 经典 macOS 微信沙盒容器目录
    const legacyRoot = path.join(
      os.homedir(),
      'Library',
      'Containers',
      'com.tencent.xinWeChat',
      'Data',
      'Library',
      'Application Support',
      'com.tencent.xinWeChat'
    );
    this.probeMacWeChatContainer(legacyRoot, 'macOS 微信文件目录', addCandidate);

    // 2. 新版 macOS 微信 4.x xwechat_files 容器目录
    const modernRoot = path.join(
      os.homedir(),
      'Library',
      'Containers',
      'com.tencent.xinWeChat',
      'Data',
      'Documents',
      'xwechat_files'
    );
    this.probeMacWeChatContainer(modernRoot, '新版 macOS 微信目录 (xwechat_files)', addCandidate);

    return candidates;
  }

  resolveWeChatInputPath(inputPath: string): WeChatPathCandidate[] {
    const candidates: WeChatPathCandidate[] = [];
    const seen = new Set<string>();
    const addCandidate = (target: string, label: string, requiresPermissionGrant = false): void => {
      if (seen.has(target)) return;
      seen.add(target);
      candidates.push({
        path: target,
        label,
        exists: fs.existsSync(target),
        requiresPermissionGrant
      });
    };

    if (fs.existsSync(inputPath)) {
      const msgFile = path.join(inputPath, 'msg', 'file');
      if (fs.existsSync(msgFile)) {
        addCandidate(msgFile, 'macOS 微信目录 (msg/file)');
        return candidates;
      }
      this.probeMacWeChatContainer(inputPath, 'macOS 微信目录', addCandidate);
      if (candidates.length === 0) {
        addCandidate(inputPath, '自定义监听目录');
      }
    } else {
      addCandidate(inputPath, '指定目录');
    }
    return candidates;
  }

  private probeMacWeChatContainer(
    rootDir: string,
    label: string,
    addCandidate: (target: string, label: string, requiresPermissionGrant?: boolean) => void
  ): void {
    try {
      if (!fs.existsSync(rootDir)) return;
      const versionDirs = fs.readdirSync(rootDir, { withFileTypes: true });
      let foundDeep = false;

      for (const ver of versionDirs) {
        if (!ver.isDirectory()) continue;
        const verPath = path.join(rootDir, ver.name);
        const subDirs = fs.readdirSync(verPath, { withFileTypes: true });
        for (const sub of subDirs) {
          if (!sub.isDirectory()) continue;
          const msgTemp = path.join(verPath, sub.name, 'Message', 'MessageTemp');
          if (fs.existsSync(msgTemp)) {
            foundDeep = true;
            addCandidate(msgTemp, `${label} · MessageTemp`);
          }
          const msgFile = path.join(verPath, sub.name, 'msg', 'file');
          if (fs.existsSync(msgFile)) {
            foundDeep = true;
            addCandidate(msgFile, `${label} · msg/file`);
          }
        }
      }

      if (!foundDeep) {
        addCandidate(rootDir, label);
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'EPERM' || code === 'EACCES') {
        addCandidate(rootDir, `${label}（需要授予目录访问权限）`, true);
      }
    }
  }

  createTrayIcon(nativeImage: typeof Electron.nativeImage): TrayIconConfig {
    const dataUrl = `data:image/svg+xml;base64,${Buffer.from(MAC_TRAY_TEMPLATE_SVG, 'utf8').toString('base64')}`;
    const icon = nativeImage.createFromDataURL(dataUrl).resize({ width: 18, height: 18 });
    icon.setTemplateImage(true);
    return {
      icon,
      tooltip: 'LabBox'
    };
  }

  getWindowOptions(): Partial<Electron.BrowserWindowConstructorOptions> {
    return {
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 16, y: 16 }
    };
  }

  shouldQuitOnAllWindowsClosed(): boolean {
    // macOS 下关闭所有窗口时保留在 Dock/菜单栏运行
    return false;
  }
}
