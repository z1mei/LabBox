import fs from 'node:fs';
import { Menu, Notification, Tray, nativeImage, shell, type BrowserWindow } from 'electron';
import type { IPlatformAdapter } from '@main/platform';
import type { DatabaseService } from '../database/DatabaseService';

export class SystemIntegrationService {
  private tray: Tray | null = null;
  private reminderTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly platform: IPlatformAdapter,
    private readonly db: DatabaseService,
    private readonly getMainWindow: () => BrowserWindow | null,
    private readonly showMainWindow: () => void,
    private readonly onScanNowRequested: () => void,
    private readonly onQuitRequested: () => void,
    private readonly onNavigateTask: (taskId: string) => void
  ) {}

  async openWithDefaultApp(absPath: string): Promise<void> {
    if (!fs.existsSync(absPath)) {
      throw new Error(`文件不存在或已被移动：${absPath}`);
    }
    const errMessage = await shell.openPath(absPath);
    if (errMessage) {
      throw new Error(`无法打开文件（请检查是否已安装对应软件）：${errMessage}`);
    }
  }

  revealInFileManager(absPath: string): void {
    if (!fs.existsSync(absPath)) {
      throw new Error(`路径不存在：${absPath}`);
    }
    shell.showItemInFolder(absPath);
  }

  initTray(): void {
    if (this.tray) return;
    const { icon, tooltip } = this.platform.createTrayIcon(nativeImage);
    this.tray = new Tray(icon);
    this.tray.setToolTip(tooltip);

    const contextMenu = Menu.buildFromTemplate([
      {
        label: '打开 LabBox',
        click: () => this.showMainWindow()
      },
      {
        label: '立即扫描微信目录',
        click: () => this.onScanNowRequested()
      },
      { type: 'separator' },
      {
        label: '退出 LabBox',
        click: () => this.onQuitRequested()
      }
    ]);

    this.tray.setContextMenu(contextMenu);
    this.tray.on('click', () => {
      const win = this.getMainWindow();
      if (win && win.isVisible() && !win.isMinimized()) {
        win.focus();
      } else {
        this.showMainWindow();
      }
    });
  }

  notifySnifferDetected(fileName: string): void {
    if (!Notification.isSupported()) return;
    const notification = new Notification({
      title: 'LabBox 发现疑似作业文件',
      body: `「${fileName}」已进入微信嗅探箱，点击查看并一键归档。`
    });
    notification.on('click', () => {
      this.showMainWindow();
    });
    notification.show();
  }

  startReminderScheduler(): void {
    this.stopReminderScheduler();
    this.checkDueTasks();
    this.reminderTimer = setInterval(() => {
      this.checkDueTasks();
    }, 60 * 1000);
  }

  stopReminderScheduler(): void {
    if (this.reminderTimer) {
      clearInterval(this.reminderTimer);
      this.reminderTimer = null;
    }
  }

  checkDueTasks(): void {
    if (!Notification.isSupported()) return;
    const settings = this.db.getSettings();
    const tasks = this.db.listTasksWithFiles(settings.workspaceRoot);
    const thresholds = [...settings.reminderHoursBefore].sort((a, b) => a - b);
    const nowMs = Date.now();

    for (const task of tasks) {
      if (task.status === 'completed' || task.status === 'archived') continue;
      const deadlineMs = new Date(task.deadline).getTime();
      if (Number.isNaN(deadlineMs)) continue;

      const hoursLeft = (deadlineMs - nowMs) / 3600_000;
      if (hoursLeft < -24) continue;

      for (const threshold of thresholds) {
        if (hoursLeft <= threshold && !this.db.hasNotificationSent(task.id, threshold)) {
          const title =
            hoursLeft < 0
              ? `作业已逾期：${task.courseName}`
              : `作业临近截止（不足 ${threshold} 小时）`;
          const body = `${task.courseName} · ${task.experimentLabel}`;
          const notification = new Notification({ title, body });
          notification.on('click', () => {
            this.showMainWindow();
            this.onNavigateTask(task.id);
          });
          notification.show();
          this.db.markNotificationSent(task.id, threshold);
          break;
        }
      }
    }
  }

  destroy(): void {
    this.stopReminderScheduler();
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
