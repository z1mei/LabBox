import fs from 'node:fs';
import path from 'node:path';
import { app, net, shell } from 'electron';
import {
  GITHUB_LATEST_RELEASE_API,
  GITHUB_RELEASES_LIST_API,
  GITHUB_RELEASES_PAGE_URL,
  GITHUB_REPO_URL,
  isAllowedGitHubUpdateUrl,
  isNewerVersion,
  selectReleaseAssetForPlatform,
  type PlatformOS,
  type UpdateCheckResult,
  type UpdateDownloadProgress,
  type UpdateReleaseAsset
} from '@shared/index';
import type { DatabaseService } from '../database/DatabaseService';

interface GitHubReleaseAssetPayload {
  name?: string;
  size?: number;
  browser_download_url?: string;
}

interface GitHubReleasePayload {
  tag_name?: string;
  name?: string;
  html_url?: string;
  body?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAssetPayload[];
}

const REQUEST_TIMEOUT_MS = 15_000;
const PROGRESS_THROTTLE_MS = 120;

export class UpdateService {
  private lastResult: UpdateCheckResult | null = null;
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private activeDownloadController: AbortController | null = null;
  private readonly downloadedPaths = new Set<string>();

  constructor(
    private readonly db: DatabaseService,
    private readonly platformOs: PlatformOS,
    private readonly arch: string,
    private readonly onUpdateAvailable: (result: UpdateCheckResult) => void
  ) {}

  getLastResult(): UpdateCheckResult | null {
    return this.lastResult;
  }

  scheduleStartupCheck(delayMs = 5000): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
    }
    this.startupTimer = setTimeout(() => {
      this.startupTimer = null;
      if (!this.db.getSettings().autoCheckUpdates) return;
      void this.checkForUpdates().then((result) => {
        if (result.status === 'update_available') {
          this.onUpdateAvailable(result);
        }
      });
    }, delayMs);
  }

  async checkForUpdates(): Promise<UpdateCheckResult> {
    const currentVersion = app.getVersion();
    const checkedAt = new Date().toISOString();

    try {
      const release = await this.fetchLatestRelease(currentVersion);
      if (!release || !release.tag_name) {
        const upToDate: UpdateCheckResult = {
          status: 'up_to_date',
          currentVersion,
          releaseUrl: GITHUB_RELEASES_PAGE_URL,
          checkedAt
        };
        this.lastResult = upToDate;
        return upToDate;
      }

      const latestTag = release.tag_name.trim();
      const assets: UpdateReleaseAsset[] = (release.assets ?? [])
        .filter((a) => Boolean(a.name && a.browser_download_url))
        .map((a) => ({
          name: String(a.name),
          sizeBytes: typeof a.size === 'number' && a.size > 0 ? a.size : 0,
          downloadUrl: String(a.browser_download_url)
        }));

      const matchedAsset = selectReleaseAssetForPlatform(assets, this.platformOs, this.arch);
      const releaseUrl =
        release.html_url && isAllowedGitHubUpdateUrl(release.html_url)
          ? release.html_url
          : GITHUB_RELEASES_PAGE_URL;

      const hasUpdate = isNewerVersion(currentVersion, latestTag);
      const result: UpdateCheckResult = {
        status: hasUpdate ? 'update_available' : 'up_to_date',
        currentVersion,
        latestVersion: latestTag.replace(/^[vV]/, ''),
        releaseName: release.name?.trim() || latestTag,
        releaseUrl,
        releaseNotes: release.body?.trim() || '',
        publishedAt: release.published_at || undefined,
        matchedAsset,
        checkedAt
      };
      this.lastResult = result;
      return result;
    } catch (err) {
      const message = this.formatCheckErrorMessage(err);
      const errorResult: UpdateCheckResult = {
        status: 'error',
        currentVersion,
        releaseUrl: GITHUB_RELEASES_PAGE_URL,
        checkedAt,
        errorMessage: message
      };
      this.lastResult = errorResult;
      return errorResult;
    }
  }

  async downloadUpdate(
    asset: UpdateReleaseAsset,
    onProgress: (progress: UpdateDownloadProgress) => void
  ): Promise<UpdateDownloadProgress> {
    if (!isAllowedGitHubUpdateUrl(asset.downloadUrl)) {
      const rejected: UpdateDownloadProgress = {
        status: 'error',
        assetName: asset.name,
        receivedBytes: 0,
        totalBytes: asset.sizeBytes,
        percent: 0,
        errorMessage: '下载地址不在受信任的 GitHub 仓库域名范围内'
      };
      onProgress(rejected);
      return rejected;
    }

    // 若已有进行中的下载，先取消上一个
    this.cancelDownload();

    const controller = new AbortController();
    this.activeDownloadController = controller;

    const safeFileName = this.sanitizeDownloadFileName(asset.name);
    const downloadsDir = app.getPath('downloads');
    fs.mkdirSync(downloadsDir, { recursive: true });
    const targetPath = this.resolveUniqueFilePath(downloadsDir, safeFileName);
    const partPath = `${targetPath}.part`;

    let fileStream: fs.WriteStream | null = null;
    let receivedBytes = 0;
    let totalBytes = asset.sizeBytes > 0 ? asset.sizeBytes : 0;

    try {
      onProgress({
        status: 'downloading',
        assetName: safeFileName,
        receivedBytes: 0,
        totalBytes,
        percent: 0
      });

      const response = await net.fetch(asset.downloadUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': `LabBox/${app.getVersion()}`
        }
      });

      if (!response.ok || !response.body) {
        throw new Error(`下载失败（HTTP ${response.status}）`);
      }

      const contentLengthHeader = response.headers.get('content-length');
      if (contentLengthHeader) {
        const parsedLen = Number(contentLengthHeader);
        if (Number.isFinite(parsedLen) && parsedLen > 0) {
          totalBytes = parsedLen;
        }
      }

      fileStream = fs.createWriteStream(partPath);
      const reader = response.body.getReader();
      let lastEmitAt = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        const chunk = Buffer.from(value);
        await new Promise<void>((resolve, reject) => {
          fileStream!.write(chunk, (err) => {
            if (err) reject(err);
            else resolve();
          });
        });

        receivedBytes += chunk.byteLength;
        const now = Date.now();
        if (now - lastEmitAt >= PROGRESS_THROTTLE_MS) {
          lastEmitAt = now;
          onProgress({
            status: 'downloading',
            assetName: safeFileName,
            receivedBytes,
            totalBytes,
            percent: totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 0
          });
        }
      }

      await new Promise<void>((resolve, reject) => {
        fileStream!.end((err?: Error | null) => {
          if (err) reject(err);
          else resolve();
        });
      });
      fileStream = null;

      fs.renameSync(partPath, targetPath);
      this.downloadedPaths.add(targetPath);

      const completed: UpdateDownloadProgress = {
        status: 'completed',
        assetName: safeFileName,
        receivedBytes,
        totalBytes: totalBytes > 0 ? totalBytes : receivedBytes,
        percent: 100,
        savedPath: targetPath
      };
      onProgress(completed);
      return completed;
    } catch (err) {
      if (fileStream) {
        fileStream.destroy();
        fileStream = null;
      }
      if (fs.existsSync(partPath)) {
        try {
          fs.unlinkSync(partPath);
        } catch {
          // 忽略临时文件清理失败
        }
      }

      if (controller.signal.aborted) {
        const cancelled: UpdateDownloadProgress = {
          status: 'cancelled',
          assetName: safeFileName,
          receivedBytes,
          totalBytes,
          percent: totalBytes > 0 ? Math.round((receivedBytes / totalBytes) * 100) : 0
        };
        onProgress(cancelled);
        return cancelled;
      }

      const failed: UpdateDownloadProgress = {
        status: 'error',
        assetName: safeFileName,
        receivedBytes,
        totalBytes,
        percent: totalBytes > 0 ? Math.round((receivedBytes / totalBytes) * 100) : 0,
        errorMessage: err instanceof Error ? err.message : '下载安装包失败，请重试或前往 GitHub 手动下载'
      };
      onProgress(failed);
      return failed;
    } finally {
      if (this.activeDownloadController === controller) {
        this.activeDownloadController = null;
      }
    }
  }

  cancelDownload(): void {
    if (this.activeDownloadController) {
      this.activeDownloadController.abort();
      this.activeDownloadController = null;
    }
  }

  async openDownloadedUpdate(savedPath: string, revealOnly = false): Promise<void> {
    if (!this.downloadedPaths.has(savedPath)) {
      throw new Error('未找到对应的已下载安装包记录');
    }
    if (!fs.existsSync(savedPath)) {
      throw new Error('安装包文件已被移动或删除，请重新下载');
    }
    if (revealOnly) {
      shell.showItemInFolder(savedPath);
      return;
    }
    const errMsg = await shell.openPath(savedPath);
    if (errMsg) {
      throw new Error(`无法打开安装包：${errMsg}`);
    }
  }

  async openUpdateUrl(url?: string): Promise<void> {
    const target = (url ?? '').trim() || GITHUB_REPO_URL;
    if (!isAllowedGitHubUpdateUrl(target)) {
      throw new Error('仅允许打开官方 GitHub 仓库链接');
    }
    await shell.openExternal(target);
  }

  destroy(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    this.cancelDownload();
  }

  private async fetchLatestRelease(currentVersion: string): Promise<GitHubReleasePayload | null> {
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': `LabBox/${currentVersion}`
    };

    const latestRes = await this.fetchWithTimeout(GITHUB_LATEST_RELEASE_API, headers);
    if (latestRes.ok) {
      return (await latestRes.json()) as GitHubReleasePayload;
    }

    if (latestRes.status === 404) {
      const listRes = await this.fetchWithTimeout(GITHUB_RELEASES_LIST_API, headers);
      if (listRes.ok) {
        const list = (await listRes.json()) as GitHubReleasePayload[];
        return list.find((item) => !item.draft) ?? null;
      }
      if (listRes.status === 403) {
        throw new Error('RATE_LIMIT');
      }
      throw new Error(`HTTP_${listRes.status}`);
    }

    if (latestRes.status === 403) {
      throw new Error('RATE_LIMIT');
    }
    throw new Error(`HTTP_${latestRes.status}`);
  }

  private async fetchWithTimeout(
    url: string,
    headers: Record<string, string>
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await net.fetch(url, {
        headers,
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private sanitizeDownloadFileName(rawName: string): string {
    const base = path.basename(rawName.trim()).replace(/[<>:"/\\|?*]/g, '_');
    return base && base !== '.' && base !== '..' ? base : 'LabBox-update';
  }

  private resolveUniqueFilePath(dir: string, fileName: string): string {
    const parsed = path.parse(fileName);
    let candidate = path.join(dir, fileName);
    let idx = 2;
    while (fs.existsSync(candidate)) {
      candidate = path.join(dir, `${parsed.name}-${idx}${parsed.ext}`);
      idx += 1;
    }
    return candidate;
  }

  private formatCheckErrorMessage(err: unknown): string {
    if (err instanceof Error) {
      if (err.name === 'AbortError') {
        return '连接 GitHub 更新服务超时，请检查网络或代理设置后重试';
      }
      if (err.message === 'RATE_LIMIT') {
        return 'GitHub 接口请求过于频繁（已触发限流），请稍后重试或前往 Releases 页面查看';
      }
      if (err.message.startsWith('HTTP_')) {
        return `GitHub 更新服务返回异常状态（${err.message.replace('HTTP_', 'HTTP ')}），请稍后重试`;
      }
      return `检查更新失败：${err.message}`;
    }
    return '检查更新失败，请检查网络连接后重试';
  }
}
