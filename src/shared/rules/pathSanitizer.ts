/**
 * 跨平台目录段与文件名安全清洗工具。
 * 取 Windows 与 macOS 最严格的字符交集，确保同步跨平台时不产生非法路径。
 */
const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9'
]);

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
const ILLEGAL_SEGMENT_CHARS_RE = /[\\/:*?"<>|]/g;

export function sanitizeSegment(input: string, fallback = '未命名'): string {
  let cleaned = input
    .replace(CONTROL_CHARS_RE, '')
    .replace(ILLEGAL_SEGMENT_CHARS_RE, '_')
    .replace(/\s+/g, ' ')
    .trim();

  // Windows 不允许目录或文件名以点号或空格结尾
  cleaned = cleaned.replace(/[. ]+$/g, '').trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    cleaned = fallback;
  }

  if (WINDOWS_RESERVED_NAMES.has(cleaned.toUpperCase())) {
    cleaned = `${cleaned}_dir`;
  }

  if (cleaned.length > 80) {
    cleaned = cleaned.slice(0, 80).replace(/[. ]+$/g, '').trim() || fallback;
  }

  return cleaned;
}

export function sanitizeFileName(fileName: string, fallback = 'file'): string {
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === fileName.length - 1) {
    return sanitizeSegment(fileName, fallback);
  }
  const base = fileName.slice(0, lastDot);
  const ext = fileName.slice(lastDot).replace(ILLEGAL_SEGMENT_CHARS_RE, '');
  return `${sanitizeSegment(base, fallback)}${ext}`;
}

export function normalizePosixPath(relPath: string): string {
  return relPath.replace(/\\/g, '/').replace(/^\/+/, '');
}

export function buildRelativeTaskDir(
  semester: string,
  courseName: string,
  experimentLabel: string
): string {
  return [
    sanitizeSegment(semester, '默认学期'),
    sanitizeSegment(courseName, '未分类课程'),
    sanitizeSegment(experimentLabel, '未命名作业')
  ].join('/');
}
