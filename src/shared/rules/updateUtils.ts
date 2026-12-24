import type { PlatformOS, UpdateReleaseAsset } from '../types/domain';

export const GITHUB_REPO_OWNER = 'z1mei';
export const GITHUB_REPO_NAME = 'LabBox';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`;
export const GITHUB_RELEASES_PAGE_URL = `${GITHUB_REPO_URL}/releases`;
export const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
export const GITHUB_RELEASES_LIST_API = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases?per_page=5`;

const ALLOWED_ASSET_HOSTS = new Set([
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com'
]);

const IGNORED_ASSET_SUFFIXES = ['.blockmap', '.yml', '.yaml', '.sha256', '.sha256sum', '.sig'];

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
}

/**
 * 解析版本号（支持 v1.1、1.1.0、v2.0.0-beta.1 等格式）。
 * 缺失的 minor/patch 位按 0 归一化，确保 v1.1 与 1.1.0 等价。
 */
export function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = raw.trim().replace(/^[vV]/, '');
  const match = cleaned.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/);
  if (!match) return null;

  return {
    major: Number(match[1]),
    minor: match[2] !== undefined ? Number(match[2]) : 0,
    patch: match[3] !== undefined ? Number(match[3]) : 0,
    prerelease: match[4] ?? null
  };
}

/**
 * 比较两个版本号：
 * - 返回 > 0 表示 a > b
 * - 返回 0 表示 a == b
 * - 返回 < 0 表示 a < b
 * 同主次修订号下，正式版大于预发布版。
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;

  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;

  if (pa.prerelease === pb.prerelease) return 0;
  if (pa.prerelease === null) return 1;
  if (pb.prerelease === null) return -1;

  const partsA = pa.prerelease.split('.');
  const partsB = pb.prerelease.split('.');
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i += 1) {
    const segA = partsA[i];
    const segB = partsB[i];
    if (segA === undefined) return -1;
    if (segB === undefined) return 1;

    const numA = /^\d+$/.test(segA) ? Number(segA) : null;
    const numB = /^\d+$/.test(segB) ? Number(segB) : null;
    if (numA !== null && numB !== null) {
      if (numA !== numB) return numA - numB;
    } else if (numA !== null) {
      return -1;
    } else if (numB !== null) {
      return 1;
    } else if (segA !== segB) {
      return segA < segB ? -1 : 1;
    }
  }
  return 0;
}

export function isNewerVersion(currentVersion: string, candidateVersion: string): boolean {
  return compareSemver(candidateVersion, currentVersion) > 0;
}

export function selectReleaseAssetForPlatform(
  assets: UpdateReleaseAsset[],
  platform: PlatformOS,
  arch: string
): UpdateReleaseAsset | null {
  const candidates = assets.filter((asset) => {
    const lower = asset.name.toLowerCase();
    return !IGNORED_ASSET_SUFFIXES.some((suffix) => lower.endsWith(suffix));
  });

  if (candidates.length === 0) return null;

  const findFirst = (predicate: (lowerName: string) => boolean): UpdateReleaseAsset | null =>
    candidates.find((item) => predicate(item.name.toLowerCase())) ?? null;

  if (platform === 'darwin') {
    const isArm = arch === 'arm64';
    if (isArm) {
      return (
        findFirst((n) => n.endsWith('.dmg') && (n.includes('arm64') || n.includes('aarch64'))) ??
        findFirst((n) => n.endsWith('.dmg') && n.includes('universal')) ??
        findFirst((n) => n.endsWith('.dmg') && !n.includes('x64') && !n.includes('intel')) ??
        findFirst((n) => n.endsWith('.zip') && (n.includes('arm64') || n.includes('aarch64'))) ??
        findFirst((n) => n.endsWith('.zip') && n.includes('universal')) ??
        findFirst((n) => n.endsWith('.dmg'))
      );
    }
    return (
      findFirst((n) => n.endsWith('.dmg') && (n.includes('x64') || n.includes('intel'))) ??
      findFirst((n) => n.endsWith('.dmg') && n.includes('universal')) ??
      findFirst((n) => n.endsWith('.dmg') && !n.includes('arm64') && !n.includes('aarch64')) ??
      findFirst((n) => n.endsWith('.zip') && (n.includes('x64') || n.includes('intel'))) ??
      findFirst((n) => n.endsWith('.dmg'))
    );
  }

  if (platform === 'win32') {
    return (
      findFirst((n) => n.endsWith('.exe') && n.includes('setup')) ??
      findFirst((n) => n.endsWith('.exe')) ??
      findFirst((n) => n.endsWith('.7z') && n.includes('portable')) ??
      findFirst((n) => n.endsWith('.7z') || n.endsWith('.zip'))
    );
  }

  return (
    findFirst((n) => n.endsWith('.appimage')) ??
    findFirst((n) => n.endsWith('.deb')) ??
    findFirst((n) => n.endsWith('.tar.gz'))
  );
}

/**
 * 仅允许打开或下载来自 z1mei/LabBox GitHub 仓库及其官方附件 CDN 的 HTTPS 链接。
 */
export function isAllowedGitHubUpdateUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;

    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_ASSET_HOSTS.has(host)) {
      return true;
    }

    if (host === 'github.com') {
      const repoPrefix = `/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`.toLowerCase();
      const lowerPath = parsed.pathname.toLowerCase();
      return lowerPath === repoPrefix || lowerPath.startsWith(`${repoPrefix}/`);
    }

    return false;
  } catch {
    return false;
  }
}
