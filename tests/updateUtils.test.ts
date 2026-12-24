import { describe, expect, it } from 'vitest';
import {
  compareSemver,
  GITHUB_RELEASES_PAGE_URL,
  GITHUB_REPO_URL,
  isAllowedGitHubUpdateUrl,
  isNewerVersion,
  parseSemver,
  selectReleaseAssetForPlatform,
  type UpdateReleaseAsset
} from '@shared/index';

describe('updateUtils', () => {
  it('parses and compares semver versions accurately including short tags like v1.1', () => {
    expect(parseSemver('v1.1')).toEqual({
      major: 1,
      minor: 1,
      patch: 0,
      prerelease: null
    });
    expect(parseSemver('1.2.3-beta.1')).toEqual({
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: 'beta.1'
    });
    expect(parseSemver('not-a-version')).toBeNull();

    expect(compareSemver('1.1.0', 'v1.1')).toBe(0);
    expect(compareSemver('v1.2', '1.1.0')).toBeGreaterThan(0);
    expect(compareSemver('1.1.1', '1.1.0')).toBeGreaterThan(0);
    expect(compareSemver('1.2.0', '1.2.0-beta.1')).toBeGreaterThan(0);
    expect(compareSemver('1.2.0-beta.2', '1.2.0-beta.1')).toBeGreaterThan(0);

    expect(isNewerVersion('1.1.0', 'v1.1')).toBe(false);
    expect(isNewerVersion('1.1.0', 'v1.2')).toBe(true);
    expect(isNewerVersion('1.1.0', 'v1.1.0-rc.1')).toBe(false);
  });

  it('selects matching release asset per platform and ignores metadata files', () => {
    const assets: UpdateReleaseAsset[] = [
      {
        name: 'LabBox-1.2.0-mac-arm64.dmg.blockmap',
        sizeBytes: 1024,
        downloadUrl: 'https://github.com/z1mei/LabBox/releases/download/v1.2/LabBox-1.2.0-mac-arm64.dmg.blockmap'
      },
      {
        name: 'latest-mac.yml',
        sizeBytes: 512,
        downloadUrl: 'https://github.com/z1mei/LabBox/releases/download/v1.2/latest-mac.yml'
      },
      {
        name: 'LabBox-1.2.0-mac-arm64.dmg',
        sizeBytes: 98_000_000,
        downloadUrl: 'https://github.com/z1mei/LabBox/releases/download/v1.2/LabBox-1.2.0-mac-arm64.dmg'
      },
      {
        name: 'LabBox-1.2.0-mac-universal.dmg',
        sizeBytes: 150_000_000,
        downloadUrl: 'https://github.com/z1mei/LabBox/releases/download/v1.2/LabBox-1.2.0-mac-universal.dmg'
      },
      {
        name: 'LabBox-1.2.0-win-x64-portable.7z',
        sizeBytes: 70_000_000,
        downloadUrl: 'https://github.com/z1mei/LabBox/releases/download/v1.2/LabBox-1.2.0-win-x64-portable.7z'
      },
      {
        name: 'LabBox-1.2.0-win-x64-setup.exe',
        sizeBytes: 78_000_000,
        downloadUrl: 'https://github.com/z1mei/LabBox/releases/download/v1.2/LabBox-1.2.0-win-x64-setup.exe'
      }
    ];

    expect(selectReleaseAssetForPlatform(assets, 'darwin', 'arm64')?.name).toBe(
      'LabBox-1.2.0-mac-arm64.dmg'
    );
    expect(selectReleaseAssetForPlatform(assets, 'darwin', 'x64')?.name).toBe(
      'LabBox-1.2.0-mac-universal.dmg'
    );
    expect(selectReleaseAssetForPlatform(assets, 'win32', 'x64')?.name).toBe(
      'LabBox-1.2.0-win-x64-setup.exe'
    );

    const onlyMetadata = assets.slice(0, 2);
    expect(selectReleaseAssetForPlatform(onlyMetadata, 'darwin', 'arm64')).toBeNull();
  });

  it('allows only HTTPS URLs from z1mei/LabBox GitHub repo and official asset CDNs', () => {
    expect(isAllowedGitHubUpdateUrl(GITHUB_REPO_URL)).toBe(true);
    expect(isAllowedGitHubUpdateUrl(GITHUB_RELEASES_PAGE_URL)).toBe(true);
    expect(
      isAllowedGitHubUpdateUrl('https://github.com/z1mei/LabBox/releases/tag/v1.1')
    ).toBe(true);
    expect(
      isAllowedGitHubUpdateUrl(
        'https://objects.githubusercontent.com/github-production-release-asset-2e65be/demo'
      )
    ).toBe(true);
    expect(
      isAllowedGitHubUpdateUrl('https://release-assets.githubusercontent.com/demo/LabBox.dmg')
    ).toBe(true);

    expect(isAllowedGitHubUpdateUrl('http://github.com/z1mei/LabBox')).toBe(false);
    expect(isAllowedGitHubUpdateUrl('https://github.com/z1mei/LabBoxEvil')).toBe(false);
    expect(isAllowedGitHubUpdateUrl('https://github.com/other/LabBox')).toBe(false);
    expect(isAllowedGitHubUpdateUrl('https://evil.example.com/LabBox.exe')).toBe(false);
    expect(isAllowedGitHubUpdateUrl('not-a-url')).toBe(false);
  });
});
