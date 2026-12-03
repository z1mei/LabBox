import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import {
  evaluateSnifferCandidate,
  parseHomeworkMetadataFromName,
  type SnifferEventItem
} from '@shared/index';
import type { DatabaseService } from '../database/DatabaseService';

const MAX_FULL_HASH_BYTES = 20 * 1024 * 1024;
const RECENT_SCAN_DAYS = 14;
const WATCH_MONTH_CUTOFF_DAYS = 60;

const SKIP_WECHAT_INTERNAL_DIRS = new Set([
  'all users',
  'all_users',
  'applet',
  'apm_record',
  'backup',
  'business',
  'cache',
  'config',
  'db_storage',
  'emotion',
  'head_imgs',
  'image',
  'login',
  'resource',
  'sqlite',
  'temp',
  'thumb',
  'video',
  'wmpf'
]);

const MONTH_DIR_RE = /^(\d{4})-(\d{2})$/;

function isExpiredMonthFolder(dirName: string, cutoffMs: number): boolean {
  const match = MONTH_DIR_RE.exec(dirName);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return false;
  // 该月份最后一毫秒
  const monthEndMs = new Date(year, month, 0, 23, 59, 59, 999).getTime();
  return monthEndMs < cutoffMs;
}

export function shouldSkipWeChatDirectory(dirName: string, cutoffMs: number): boolean {
  const lower = dirName.toLowerCase();
  if (SKIP_WECHAT_INTERNAL_DIRS.has(lower)) return true;
  return isExpiredMonthFolder(dirName, cutoffMs);
}

export function computeFastFileHash(filePath: string, sizeBytes: number): string {
  const hash = crypto.createHash('sha256');
  if (sizeBytes <= MAX_FULL_HASH_BYTES) {
    hash.update(fs.readFileSync(filePath));
    return hash.digest('hex');
  }
  const fd = fs.openSync(filePath, 'r');
  try {
    const chunk = Buffer.alloc(65536);
    const bytesReadHead = fs.readSync(fd, chunk, 0, chunk.length, 0);
    hash.update(chunk.subarray(0, bytesReadHead));
    const tailOffset = Math.max(0, sizeBytes - chunk.length);
    const bytesReadTail = fs.readSync(fd, chunk, 0, chunk.length, tailOffset);
    hash.update(chunk.subarray(0, bytesReadTail));
    hash.update(String(sizeBytes));
    return hash.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

export class WeChatSnifferService {
  private watcher: FSWatcher | null = null;
  private watchingDirsKey = '';

  constructor(
    private readonly db: DatabaseService,
    private readonly onDetected: (item: SnifferEventItem) => void
  ) {}

  async startOrReload(): Promise<void> {
    const settings = this.db.getSettings();
    if (!settings.snifferEnabled || !settings.wechatConfirmed) {
      await this.stop();
      return;
    }

    const validDirs = settings.wechatDirectories.filter((d) => fs.existsSync(d));
    const nextKey = validDirs.join('|');
    if (this.watcher && this.watchingDirsKey === nextKey) {
      return;
    }

    await this.stop();
    if (validDirs.length === 0) return;

    this.watchingDirsKey = nextKey;
    const watchCutoffMs = Date.now() - WATCH_MONTH_CUTOFF_DAYS * 24 * 3600 * 1000;

    this.watcher = chokidar.watch(validDirs, {
      ignoreInitial: true,
      depth: 5,
      persistent: true,
      ignored: (targetPath, stats) => {
        if (!stats?.isDirectory()) return false;
        const name = path.basename(targetPath);
        return shouldSkipWeChatDirectory(name, watchCutoffMs);
      },
      awaitWriteFinish: {
        stabilityThreshold: 1600,
        pollInterval: 300
      }
    });

    this.watcher.on('add', (filePath) => {
      this.processCandidateFile(filePath);
    });
    this.watcher.on('change', (filePath) => {
      this.processCandidateFile(filePath);
    });
  }

  async stop(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
      this.watchingDirsKey = '';
    }
  }

  scanRecentFilesNow(maxAgeDays: number = RECENT_SCAN_DAYS): SnifferEventItem[] {
    const settings = this.db.getSettings();
    if (!settings.wechatConfirmed || settings.wechatDirectories.length === 0) {
      return [];
    }

    const cutoffMs = Date.now() - maxAgeDays * 24 * 3600 * 1000;
    const newlyDetected: SnifferEventItem[] = [];

    for (const dir of settings.wechatDirectories) {
      if (!fs.existsSync(dir)) continue;
      this.walkDirectory(dir, 0, 5, cutoffMs, (filePath, stat) => {
        const latestTimestamp = Math.max(stat.mtimeMs, stat.birthtimeMs, stat.ctimeMs);
        if (latestTimestamp < cutoffMs) return;
        const item = this.processCandidateFile(filePath, false);
        if (item) {
          newlyDetected.push(item);
        }
      });
    }

    return newlyDetected;
  }

  processCandidateFile(filePath: string, notify = true): SnifferEventItem | null {
    try {
      if (!fs.existsSync(filePath)) return null;
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) return null;

      const settings = this.db.getSettings();
      const fileName = path.basename(filePath);

      const evaluation = evaluateSnifferCandidate(fileName, {
        knownCourses: settings.courses,
        positiveKeywords: settings.snifferPositiveKeywords,
        negativeKeywords: settings.snifferNegativeKeywords
      });

      if (!evaluation.matched) return null;

      const fileHash = computeFastFileHash(filePath, stat.size);
      if (this.db.hasKnownSnifferFile(filePath, fileHash)) {
        return null;
      }

      const parsed = parseHomeworkMetadataFromName(fileName, settings.courses);
      const item: SnifferEventItem = {
        id: crypto.randomUUID(),
        sourcePath: filePath,
        fileName,
        extension: evaluation.extension,
        sizeBytes: stat.size,
        fileHash,
        detectedAt: new Date().toISOString(),
        status: 'pending',
        suggestedCourse: parsed.suggestedCourse,
        suggestedExperiment: parsed.suggestedExperiment,
        suggestedRole: evaluation.suggestedRole,
        matchedReasons: evaluation.reasons
      };

      this.db.insertSnifferEvent(item);
      if (notify) {
        this.onDetected(item);
      }
      return item;
    } catch {
      return null;
    }
  }

  private walkDirectory(
    dirPath: string,
    currentDepth: number,
    maxDepth: number,
    cutoffMs: number,
    onFile: (filePath: string, stat: fs.Stats) => void
  ): void {
    if (currentDepth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        if (shouldSkipWeChatDirectory(entry.name, cutoffMs)) continue;
        this.walkDirectory(fullPath, currentDepth + 1, maxDepth, cutoffMs, onFile);
      } else if (entry.isFile()) {
        try {
          const stat = fs.statSync(fullPath);
          onFile(fullPath, stat);
        } catch {
          // 忽略无法读取的文件
        }
      }
    }
  }
}
