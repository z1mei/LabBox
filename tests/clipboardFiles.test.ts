import { describe, expect, it } from 'vitest';
import {
  parseMacOsFilenamesPlist,
  parsePlainTextFilePaths,
  parseUriList,
  parseUtf16FileNameW,
  parseWin32DropFilesBuffer
} from '@main/modules/launcher/clipboardParsers';

describe('clipboardParsers', () => {
  it('parses text/uri-list entries with Chinese percent-encoded names and ignores comments', () => {
    const raw =
      '# comment line\r\n' +
      'file:///E:/docs/%E5%AE%9E%E9%AA%8C%E4%B8%80.docx\r\n' +
      'https://example.com/not-a-local-file\r\n' +
      'file:///E:/docs/lab2.pdf\r\n';

    const parsed = parseUriList(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toContain('实验一.docx');
    expect(parsed[1]).toContain('lab2.pdf');
  });

  it('parses Windows FileNameW UTF-16LE buffer', () => {
    const buf = Buffer.from('E:\\Downloads\\操作系统实验.docx\0', 'utf16le');
    expect(parseUtf16FileNameW(buf)).toEqual(['E:\\Downloads\\操作系统实验.docx']);
  });

  it('parses Windows CF_HDROP DROPFILES binary buffer with multiple UTF-16LE paths', () => {
    const payload = Buffer.from(
      'E:\\作业\\实验一.docx\0E:\\作业\\实验一资料.zip\0\0',
      'utf16le'
    );
    const header = Buffer.alloc(20);
    header.writeUInt32LE(20, 0); // pFiles offset
    header.writeUInt32LE(1, 16); // fWide = TRUE
    const dropFilesBuf = Buffer.concat([header, payload]);

    expect(parseWin32DropFilesBuffer(dropFilesBuf)).toEqual([
      'E:\\作业\\实验一.docx',
      'E:\\作业\\实验一资料.zip'
    ]);
  });

  it('parses macOS NSFilenamesPboardType XML plist with escaped characters', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <plist version="1.0">
        <array>
          <string>/Users/alice/Desktop/OS &amp; Lab/实验一.docx</string>
          <string>/Users/alice/Downloads/guide.pdf</string>
        </array>
      </plist>`;

    expect(parseMacOsFilenamesPlist(xml)).toEqual([
      '/Users/alice/Desktop/OS & Lab/实验一.docx',
      '/Users/alice/Downloads/guide.pdf'
    ]);
  });

  it('parses quoted file paths from plain text and ignores ordinary prose', () => {
    expect(
      parsePlainTextFilePaths(
        '"E:\\Courses\\OS\\lab1.docx"\r\n/Users/alice/lab2.pdf\r\n'
      )
    ).toEqual(['E:\\Courses\\OS\\lab1.docx', '/Users/alice/lab2.pdf']);

    expect(parsePlainTextFilePaths('这是一段普通复制文字，不是文件路径')).toEqual([]);
  });
});
