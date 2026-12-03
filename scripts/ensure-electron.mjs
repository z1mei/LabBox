import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

function getPlatformBinaryRelPath(platform) {
  if (platform === 'darwin') return 'Electron.app/Contents/MacOS/Electron';
  if (platform === 'win32') return 'electron.exe';
  return 'electron';
}

async function main() {
  if (process.env.ELECTRON_SKIP_BINARY_DOWNLOAD) return;

  const electronDir = path.resolve(process.cwd(), 'node_modules', 'electron');
  if (!fs.existsSync(electronDir)) return;

  const pkg = JSON.parse(fs.readFileSync(path.join(electronDir, 'package.json'), 'utf8'));
  const platformPath = getPlatformBinaryRelPath(process.platform);
  const distDir = path.join(electronDir, 'dist');
  const binaryPath = path.join(distDir, platformPath);
  const pathTxt = path.join(electronDir, 'path.txt');

  if (fs.existsSync(binaryPath) && fs.existsSync(pathTxt)) {
    return;
  }

  console.log('[LabBox] 检测到 Electron 二进制尚未完整解压，正在自动补全安装...');
  const { downloadArtifact } = require('@electron/get');
  const zipPath = await downloadArtifact({
    version: pkg.version,
    artifactName: 'electron',
    platform: process.platform,
    arch: process.arch
  });

  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  if (process.platform === 'win32') {
    const AdmZip = require('adm-zip');
    const zip = new AdmZip(zipPath);
    zip.extractAllTo(distDir, true);
  } else {
    execFileSync('unzip', ['-q', '-o', zipPath, '-d', distDir], { stdio: 'inherit' });
  }

  const extractedDts = path.join(distDir, 'electron.d.ts');
  const targetDts = path.join(electronDir, 'electron.d.ts');
  if (fs.existsSync(extractedDts)) {
    fs.renameSync(extractedDts, targetDts);
  }

  fs.writeFileSync(pathTxt, platformPath, 'utf8');
  console.log('[LabBox] Electron 运行时补全完成。');
}

main().catch((err) => {
  console.error('[LabBox] 自动补全 Electron 失败:', err);
  process.exit(1);
});
