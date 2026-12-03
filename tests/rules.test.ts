import { describe, expect, it } from 'vitest';
import {
  buildRelativeTaskDir,
  DEFAULT_NEGATIVE_KEYWORDS,
  DEFAULT_POSITIVE_KEYWORDS,
  evaluateSnifferCandidate,
  getUrgencyBucket,
  parseHomeworkMetadataFromName,
  sanitizeSegment,
  sortTasksByDeadline,
  type AssignmentTask
} from '@shared/index';

describe('pathSanitizer', () => {
  it('sanitizes Windows and macOS illegal characters and reserved names', () => {
    expect(sanitizeSegment('OS: 实验/三*<1>?')).toBe('OS_ 实验_三__1__');
    expect(sanitizeSegment('CON')).toBe('CON_dir');
    expect(sanitizeSegment('  期末报告...  ')).toBe('期末报告');
    expect(buildRelativeTaskDir('2026-2027-1', '微机原理', '实验二:流水灯')).toBe(
      '2026-2027-1/微机原理/实验二_流水灯'
    );
  });
});

describe('snifferRules (name-first, broad material extensions, no AI)', () => {
  const options = {
    knownCourses: ['微机原理', '操作系统', 'C语言程序设计'],
    positiveKeywords: DEFAULT_POSITIVE_KEYWORDS,
    negativeKeywords: DEFAULT_NEGATIVE_KEYWORDS
  };

  it('captures docx, pdf, zip and ppt/asm/c materials by filename or course match', () => {
    const asmMatch = evaluateSnifferCandidate('微机原理_流水灯.asm', options);
    expect(asmMatch.matched).toBe(true);
    expect(asmMatch.suggestedRole).toBe('material');

    const pptMatch = evaluateSnifferCandidate('操作系统第4章课件.pptx', options);
    expect(pptMatch.matched).toBe(true);
    expect(pptMatch.suggestedRole).toBe('material');

    const cMatch = evaluateSnifferCandidate('实验三_进程调度.c', options);
    expect(cMatch.matched).toBe(true);

    const zipMatch = evaluateSnifferCandidate('Lab2_Starter.zip', options);
    expect(zipMatch.matched).toBe(true);
    expect(zipMatch.suggestedRole).toBe('source');
  });

  it('rejects noise files, ignored extensions, and unrelated documents', () => {
    expect(evaluateSnifferCandidate('实验合照.jpg', options).matched).toBe(false);
    expect(evaluateSnifferCandidate('期末考试成绩单.pdf', options).matched).toBe(false);
    expect(evaluateSnifferCandidate('操作系统课程表.xlsx', options).matched).toBe(false);
    expect(evaluateSnifferCandidate('~$微机原理实验一.docx', options).matched).toBe(false);
    expect(evaluateSnifferCandidate('随机文档.docx', options).matched).toBe(false);
  });
});

describe('filenameParser', () => {
  it('extracts known course name and experiment label', () => {
    const parsed = parseHomeworkMetadataFromName('操作系统_实验三_进程调度.zip', [
      '操作系统',
      '计算机网络'
    ]);
    expect(parsed.suggestedCourse).toBe('操作系统');
    expect(parsed.suggestedExperiment).toContain('实验三');
  });

  it('infers course name and experiment even when knownCourses is empty', () => {
    const p1 = parseHomeworkMetadataFromName('微机原理实验2.pdf', []);
    expect(p1.suggestedCourse).toBe('微机原理');
    expect(p1.suggestedExperiment).toBe('实验2');

    const p2 = parseHomeworkMetadataFromName('数据结构_实验四_图论.docx', []);
    expect(p2.suggestedCourse).toBe('数据结构');
    expect(p2.suggestedExperiment).toBe('实验四 图论');

    const p3 = parseHomeworkMetadataFromName('实验一_计算机网络.docx', []);
    expect(p3.suggestedCourse).toBe('计算机网络');
    expect(p3.suggestedExperiment).toBe('实验一');
  });
});

describe('deadlineUtils', () => {
  it('categorizes urgency buckets and sorts active tasks before completed ones', () => {
    const now = new Date('2026-12-03T12:00:00Z');
    expect(getUrgencyBucket('2026-12-03T10:00:00Z', 'not_started', now)).toBe('overdue');
    expect(getUrgencyBucket('2026-12-04T06:00:00Z', 'in_progress', now)).toBe('due_24h');
    expect(getUrgencyBucket('2026-12-05T12:00:00Z', 'not_started', now)).toBe('due_3d');
    expect(getUrgencyBucket('2026-12-20T12:00:00Z', 'not_started', now)).toBe('upcoming');
    expect(getUrgencyBucket('2026-12-01T12:00:00Z', 'completed', now)).toBe('completed');

    const makeTask = (id: string, deadline: string, status: AssignmentTask['status']): AssignmentTask => ({
      id,
      semester: '2026-2027-1',
      courseName: 'OS',
      experimentLabel: id,
      deadline,
      status,
      relativeTaskDir: `2026-2027-1/OS/${id}`,
      notes: '',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-02T00:00:00Z'
    });

    const sorted = sortTasksByDeadline([
      makeTask('done', '2026-12-01T00:00:00Z', 'completed'),
      makeTask('later', '2026-12-10T00:00:00Z', 'not_started'),
      makeTask('urgent', '2026-12-04T00:00:00Z', 'in_progress')
    ]);
    expect(sorted.map((t) => t.id)).toEqual(['urgent', 'later', 'done']);
  });
});
