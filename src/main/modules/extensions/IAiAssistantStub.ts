import type { TaskWithFiles } from '@shared/index';

/**
 * V2.0 AI 助学功能预留扩展契约（V1.0 暂不实现具体 AI 调用逻辑）
 */
export interface AiAnalysisResult {
  summary: string;
  steps: string[];
  qaReferences: Array<{ question: string; answer: string }>;
}

export interface IAiAssistantProvider {
  readonly id: string;
  readonly displayName: string;
  analyzeTask(task: TaskWithFiles): Promise<AiAnalysisResult>;
}
