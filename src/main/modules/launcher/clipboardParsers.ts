import { fileURLToPath } from 'node:url';

export function parseUriList(raw: string): string[] {
  if (!raw.trim()) return [];
  const results: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (!trimmed.toLowerCase().startsWith('file://')) continue;
    try {
      const converted = fileURLToPath(trimmed);
      if (converted) results.push(converted);
    } catch {
      // 忽略格式不合法的 URI
    }
  }
  return results;
}

export function parseUtf16FileNameW(buffer: Buffer): string[] {
  if (!buffer || buffer.length === 0) return [];
  const text = buffer.toString('utf16le');
  const results: string[] = [];
  for (const seg of text.split('\0')) {
    const trimmed = seg.trim();
    if (trimmed) results.push(trimmed);
  }
  return results;
}

export function parseWin32DropFilesBuffer(buffer: Buffer): string[] {
  // Windows DROPFILES 结构头至少 20 字节：pFiles (0..3), pt (4..11), fNC (12..15), fWide (16..19)
  if (!buffer || buffer.length < 20) return [];
  const pFiles = buffer.readUInt32LE(0);
  const fWide = buffer.readUInt32LE(16) !== 0;
  if (pFiles >= buffer.length) return [];

  const payload = buffer.subarray(pFiles);
  const text = payload.toString(fWide ? 'utf16le' : 'utf8');
  const results: string[] = [];
  for (const seg of text.split('\0')) {
    if (!seg) break;
    const trimmed = seg.trim();
    if (trimmed) results.push(trimmed);
  }
  return results;
}

export function parseMacOsFilenamesPlist(xml: string): string[] {
  if (!xml.trim()) return [];
  const results: string[] = [];
  const re = /<string>([\s\S]*?)<\/string>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    const decoded = match[1]
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .trim();
    if (decoded) results.push(decoded);
  }
  return results;
}

export function parsePlainTextFilePaths(raw: string): string[] {
  if (!raw.trim()) return [];
  const results: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const unquoted = line.trim().replace(/^["']+|["']+$/g, '');
    if (!unquoted) continue;
    if (/^(?:[A-Za-z]:[\\/]|\/)/.test(unquoted)) {
      results.push(unquoted);
    }
  }
  return results;
}
