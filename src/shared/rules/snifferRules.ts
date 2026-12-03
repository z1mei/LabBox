/**
 * 明确忽略的非实验资料后缀（图片、音视频、安装包、临时下载切片等）
 */
export const IGNORED_EXTENSIONS = new Set([
  '.exe',
  '.msi',
  '.dmg',
  '.pkg',
  '.app',
  '.bat',
  '.cmd',
  '.dll',
  '.sys',
  '.tmp',
  '.temp',
  '.crdownload',
  '.part',
  '.download',
  '.downloading',
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.bmp',
  '.webp',
  '.svg',
  '.ico',
  '.heic',
  '.mp4',
  '.mov',
  '.avi',
  '.mkv',
  '.flv',
  '.wmv',
  '.mp3',
  '.wav',
  '.aac',
  '.flac',
  '.m4a',
  '.lnk',
  '.url',
  '.ini',
  '.ds_store',
  '.db',
  '.sqlite',
  '.sqlite3'
]);

/**
 * 宽泛覆盖实验报告、压缩包、PPT课件与代码/数据实验资料
 */
export const SUPPORTED_HOMEWORK_EXTENSIONS = new Set([
  '.docx',
  '.doc',
  '.pdf',
  '.zip',
  '.rar',
  '.7z',
  '.ppt',
  '.pptx',
  '.asm',
  '.s',
  '.c',
  '.cpp',
  '.cc',
  '.cxx',
  '.h',
  '.hpp',
  '.py',
  '.java',
  '.js',
  '.ts',
  '.tsx',
  '.jsx',
  '.sql',
  '.m',
  '.v',
  '.sv',
  '.vhdl',
  '.txt',
  '.md',
  '.xlsx',
  '.xls',
  '.csv',
  '.json'
]);

export const DEFAULT_POSITIVE_KEYWORDS = [
  '实验',
  '报告',
  '作业',
  '实验报告',
  '指导书',
  '任务书',
  '课程设计',
  '大作业',
  '课设',
  '课件',
  '讲义',
  '源码',
  '代码',
  '模板',
  '上机',
  '实习',
  '习题',
  'lab',
  'homework',
  'assignment',
  'report',
  'exp',
  'project',
  'coursework'
];

export const DEFAULT_NEGATIVE_KEYWORDS = [
  '发票',
  '课表',
  '课程表',
  '排课表',
  '作息表',
  '成绩单',
  '名单',
  '花名册',
  '签到',
  '简历',
  '缴费',
  '放假通知',
  '奖学金',
  '评选',
  '体检',
  '医保'
];

/** 偏配套实验资料的扩展名（用于推荐挂载角色，但也可直接作为作业新建） */
const MATERIAL_PREFERRED_EXTENSIONS = new Set([
  '.ppt',
  '.pptx',
  '.asm',
  '.s',
  '.c',
  '.cpp',
  '.cc',
  '.cxx',
  '.h',
  '.hpp',
  '.py',
  '.java',
  '.js',
  '.ts',
  '.sql',
  '.m',
  '.v',
  '.sv',
  '.vhdl',
  '.csv',
  '.xlsx',
  '.xls',
  '.txt',
  '.md',
  '.json'
]);

export interface SnifferRuleOptions {
  knownCourses: string[];
  positiveKeywords: string[];
  negativeKeywords: string[];
}

export interface SnifferEvaluationResult {
  matched: boolean;
  extension: string;
  suggestedRole: 'source' | 'material';
  reasons: string[];
}

export function getLowerExtension(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  const lastDot = base.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === base.length - 1) return '';
  return base.slice(lastDot).toLowerCase();
}

export function isSupportedHomeworkExtension(ext: string): boolean {
  const normalized = ext.toLowerCase();
  if (!normalized || IGNORED_EXTENSIONS.has(normalized)) {
    return false;
  }
  return SUPPORTED_HOMEWORK_EXTENSIONS.has(normalized);
}

/**
 * “重名称、宽格式”纯规则引擎（不使用 AI）：
 * 1. 先剔除明显非资料后缀（图片/视频/安装包/临时文件），放行常见文档、压缩包、PPT与代码文件；
 * 2. 排除黑名单关键词；
 * 3. 核心看文件名是否命中课程名称或作业/实验关键词，两者至少命中其一才捕获。
 */
export function evaluateSnifferCandidate(
  fileName: string,
  options: SnifferRuleOptions
): SnifferEvaluationResult {
  const lowerName = fileName.toLowerCase();
  const ext = getLowerExtension(fileName);

  // 微信/浏览器临时传输文件名拦截
  if (lowerName.startsWith('~$') || lowerName.startsWith('.')) {
    return {
      matched: false,
      extension: ext,
      suggestedRole: 'source',
      reasons: ['临时或隐藏文件']
    };
  }

  if (!isSupportedHomeworkExtension(ext)) {
    return {
      matched: false,
      extension: ext,
      suggestedRole: 'source',
      reasons: ['扩展名不在实验资料收录范围']
    };
  }

  const baseName = ext ? fileName.slice(0, -ext.length) : fileName;
  const lowerBase = baseName.toLowerCase();

  const hitNegative = options.negativeKeywords.find((kw) => {
    const k = kw.trim().toLowerCase();
    return k.length > 0 && lowerBase.includes(k);
  });

  if (hitNegative) {
    return {
      matched: false,
      extension: ext,
      suggestedRole: 'source',
      reasons: [`命中排除词：${hitNegative}`]
    };
  }

  const reasons: string[] = [];

  const matchedCourse = [...options.knownCourses]
    .filter((c) => c.trim().length >= 2)
    .sort((a, b) => b.length - a.length)
    .find((course) => lowerBase.includes(course.trim().toLowerCase()));

  if (matchedCourse) {
    reasons.push(`命中课程名「${matchedCourse}」`);
  }

  const matchedPositive = options.positiveKeywords.filter((kw) => {
    const k = kw.trim().toLowerCase();
    return k.length > 0 && lowerBase.includes(k);
  });

  if (matchedPositive.length > 0) {
    reasons.push(`命中关键词「${matchedPositive.slice(0, 2).join('、')}」`);
  }

  if (reasons.length === 0) {
    return {
      matched: false,
      extension: ext,
      suggestedRole: 'source',
      reasons: ['文件名未命中课程或实验作业关键词']
    };
  }

  const looksLikeReport =
    lowerBase.includes('报告') ||
    lowerBase.includes('作业') ||
    lowerBase.includes('指导书') ||
    lowerBase.includes('任务书') ||
    lowerBase.includes('report') ||
    lowerBase.includes('homework');

  const suggestedRole: 'source' | 'material' =
    MATERIAL_PREFERRED_EXTENSIONS.has(ext) && !looksLikeReport ? 'material' : 'source';

  return {
    matched: true,
    extension: ext,
    suggestedRole,
    reasons
  };
}
