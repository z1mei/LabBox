import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { clipboard } from 'electron';
import {
  parseMacOsFilenamesPlist,
  parsePlainTextFilePaths,
  parseUriList,
  parseUtf16FileNameW,
  parseWin32DropFilesBuffer
} from './clipboardParsers';

const execFileAsync = promisify(execFile);

function filterExistingRegularFiles(candidates: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of candidates) {
    if (!raw) continue;
    const normalized = path.normalize(raw);
    const key = process.platform === 'win32' ? normalized.toLowerCase() : normalized;
    if (seen.has(key)) continue;
    try {
      if (fs.existsSync(normalized) && fs.statSync(normalized).isFile()) {
        seen.add(key);
        result.push(normalized);
      }
    } catch {
      // 忽略无权访问的路径
    }
  }
  return result;
}

async function readWin32FileDropViaPowerShell(): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; (Get-Clipboard -Format FileDropList) | ForEach-Object { $_.FullName }'
      ],
      { timeout: 2000 }
    );
    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export async function readClipboardFilePaths(): Promise<string[]> {
  const collected: string[] = [];

  try {
    if (clipboard.has('text/uri-list')) {
      const uriRaw = clipboard.readBuffer('text/uri-list').toString('utf8');
      collected.push(...parseUriList(uriRaw));
    }
  } catch {
    // 忽略读取失败
  }

  if (process.platform === 'win32') {
    try {
      if (clipboard.has('CF_HDROP')) {
        collected.push(...parseWin32DropFilesBuffer(clipboard.readBuffer('CF_HDROP')));
      }
    } catch {
      // 忽略读取失败
    }

    const hasWinFileDrop = clipboard.has('FileNameW') || clipboard.has('CF_HDROP');
    if (hasWinFileDrop && collected.length <= 1) {
      collected.push(...(await readWin32FileDropViaPowerShell()));
    }

    if (collected.length === 0 && clipboard.has('FileNameW')) {
      try {
        collected.push(...parseUtf16FileNameW(clipboard.readBuffer('FileNameW')));
      } catch {
        // 忽略读取失败
      }
    }
  } else if (process.platform === 'darwin') {
    try {
      if (clipboard.has('NSFilenamesPboardType')) {
        const plistXml = clipboard.readBuffer('NSFilenamesPboardType').toString('utf8');
        collected.push(...parseMacOsFilenamesPlist(plistXml));
      }
    } catch {
      // 忽略读取失败
    }

    if (collected.length === 0) {
      try {
        const fileUrl = clipboard.read('public.file-url');
        collected.push(...parseUriList(fileUrl));
      } catch {
        // 忽略读取失败
      }
    }
  }

  if (collected.length === 0) {
    try {
      collected.push(...parsePlainTextFilePaths(clipboard.readText()));
    } catch {
      // 忽略读取失败
    }
  }

  return filterExistingRegularFiles(collected);
}
