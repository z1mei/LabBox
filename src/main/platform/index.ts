import type { PlatformOS } from '@shared/index';
import type { IPlatformAdapter } from './IPlatformAdapter';
import { MacOSAdapter } from './darwin/MacOSAdapter';
import { Win32Adapter } from './win32/Win32Adapter';

export type { IPlatformAdapter, TrayIconConfig } from './IPlatformAdapter';

export function createPlatformAdapter(platform: NodeJS.Platform = process.platform): IPlatformAdapter {
  if (platform === 'darwin') {
    return new MacOSAdapter();
  }
  if (platform === 'win32') {
    return new Win32Adapter();
  }
  // Linux 回退适配（共用类 Unix 路径策略）
  const fallback = new MacOSAdapter();
  return Object.assign(fallback, { os: 'linux' as PlatformOS });
}
