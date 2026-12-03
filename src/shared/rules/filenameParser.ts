export interface ParsedHomeworkMetadata {
  suggestedCourse: string;
  suggestedExperiment: string;
}

const EXPERIMENT_WITH_SUBTITLE_RE =
  /(实验\s*[一二三四五六七八九十百\d]+(?:[_\-\s]+[\u4e00-\u9fa5A-Za-z0-9]{1,14})?)/i;

const EXPERIMENT_PATTERNS: RegExp[] = [
  /(第[一二三四五六七八九十百\d]+次(?:实验|上机|作业))/,
  /(实验\s*[一二三四五六七八九十百\d]+)/i,
  /(Lab\s*[-_]?\s*\d+(?:[_\-\s]+[A-Za-z0-9\u4e00-\u9fa5]{1,14})?)/i,
  /(Exp\s*[-_]?\s*\d+)/i,
  /(Homework\s*[-_]?\s*\d+|HW\s*[-_]?\s*\d+)/i,
  /(课程设计|大作业|课设)/
];

const NOISE_PREFIX_RE =
  /^(?:20\d{2}(?:[-年]\d{2,4})?(?:[春夏秋冬]|第[一二]学期)?|\d{6,12}|[([（【]\d+[)\]）】])[_\-\s]*/g;

function cleanCourseCandidate(raw: string): string {
  return raw
    .replace(NOISE_PREFIX_RE, '')
    .replace(/^[_\-\s()（）【】[\]]+|[_\-\s()（）【】[\]]+$/g, '')
    .trim();
}

export function parseHomeworkMetadataFromName(
  fileName: string,
  knownCourses: string[]
): ParsedHomeworkMetadata {
  const lastDot = fileName.lastIndexOf('.');
  const baseName = lastDot > 0 ? fileName.slice(0, lastDot) : fileName;
  const lowerBase = baseName.toLowerCase();

  // 1. 优先匹配历史已知课程名（最长优先）
  let suggestedCourse =
    [...knownCourses]
      .filter((c) => c.trim().length >= 2)
      .sort((a, b) => b.length - a.length)
      .find((course) => lowerBase.includes(course.trim().toLowerCase())) ?? '';

  // 2. 识别实验序号与名称
  let suggestedExperiment = '';
  let matchedIndex = -1;
  let matchedLength = 0;

  for (const pattern of EXPERIMENT_PATTERNS) {
    const match = pattern.exec(baseName);
    if (match?.[1]) {
      suggestedExperiment = match[1].replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
      matchedIndex = match.index;
      matchedLength = match[0].length;
      break;
    }
  }

  // 3. 根据实验标记前后的文字自动补全课程名与实验副标题
  if (matchedIndex >= 0) {
    const beforeExp = cleanCourseCandidate(baseName.slice(0, matchedIndex));
    const afterExp = cleanCourseCandidate(baseName.slice(matchedIndex + matchedLength));

    if (!suggestedCourse && beforeExp.length >= 2) {
      const parts = beforeExp
        .split(/[_\-|/\\]+/)
        .map((p) => cleanCourseCandidate(p))
        .filter((p) => p.length >= 2 && !/^(?:20\d{2}|模板|指导书|报告|作业)$/.test(p));
      if (parts.length > 0) {
        suggestedCourse = parts[parts.length - 1];
      }
      // 如果前面有课程名且后面还有子标题（如 操作系统_实验三_进程调度），把子标题合并到实验名称中
      const subtitleMatch = EXPERIMENT_WITH_SUBTITLE_RE.exec(baseName);
      if (subtitleMatch?.[1]) {
        suggestedExperiment = subtitleMatch[1].replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
      }
    } else if (!suggestedCourse && afterExp.length >= 2) {
      // 如 "实验一_计算机网络.docx"：实验标记在前、课程名在后
      const afterTokens = afterExp.split(/[_\-\s]+/).filter(Boolean);
      const firstToken = cleanCourseCandidate(afterTokens[0] ?? '');
      if (firstToken.length >= 2 && firstToken.length <= 20) {
        suggestedCourse = firstToken;
      }
    } else if (suggestedCourse) {
      const subtitleMatch = EXPERIMENT_WITH_SUBTITLE_RE.exec(baseName);
      if (subtitleMatch?.[1]) {
        const candidateExp = subtitleMatch[1].replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (!candidateExp.toLowerCase().includes(suggestedCourse.toLowerCase())) {
          suggestedExperiment = candidateExp;
        }
      }
    }
  }

  // 4. 兜底提取：若没有匹配到标准“实验X”字样，按分隔符拆分 "课程_任务"
  if (!suggestedExperiment) {
    const tokens = baseName
      .split(/[_-]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (!suggestedCourse && tokens.length >= 2) {
      const candidateCourse = cleanCourseCandidate(tokens[0]);
      if (candidateCourse.length >= 2) {
        suggestedCourse = candidateCourse;
        suggestedExperiment = tokens.slice(1).join(' ');
      }
    }

    if (!suggestedExperiment) {
      let cleaned = baseName;
      if (suggestedCourse) {
        const escaped = suggestedCourse.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        cleaned = cleaned.replace(new RegExp(escaped, 'ig'), '');
      }
      cleaned = cleaned.replace(/^[_\-\s]+|[_\-\s]+$/g, '').trim();
      suggestedExperiment = cleaned || baseName;
    }
  }

  return {
    suggestedCourse,
    suggestedExperiment
  };
}
