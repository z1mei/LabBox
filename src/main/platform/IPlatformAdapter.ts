import type Electron from 'electron';
import type { PlatformOS, WeChatPathCandidate } from '@shared/index';

export interface TrayIconConfig {
  icon: Electron.NativeImage;
  tooltip: string;
}

export interface IPlatformAdapter {
  readonly os: PlatformOS;
  detectWeChatDirectories(): Promise<WeChatPathCandidate[]>;
  resolveWeChatInputPath(inputPath: string): WeChatPathCandidate[];
  getDefaultWorkspaceRoot(): string;
  createTrayIcon(nativeImage: typeof Electron.nativeImage): TrayIconConfig;
  getWindowOptions(): Partial<Electron.BrowserWindowConstructorOptions>;
  shouldQuitOnAllWindowsClosed(): boolean;
}
