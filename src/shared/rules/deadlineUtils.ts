import type { AssignmentTask, TaskStatus, UrgencyBucket } from '../types/domain';

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function getUrgencyBucket(
  deadlineIso: string,
  status: TaskStatus,
  now: Date = new Date()
): UrgencyBucket {
  if (status === 'completed' || status === 'archived') {
    return 'completed';
  }
  const target = new Date(deadlineIso).getTime();
  if (Number.isNaN(target)) {
    return 'upcoming';
  }
  const diff = target - now.getTime();
  if (diff < 0) return 'overdue';
  if (diff <= DAY_MS) return 'due_24h';
  if (diff <= 3 * DAY_MS) return 'due_3d';
  return 'upcoming';
}

export function formatRemainingTime(
  deadlineIso: string,
  status: TaskStatus,
  now: Date = new Date()
): string {
  if (status === 'completed') return '已完成';
  if (status === 'archived') return '已归档';

  const target = new Date(deadlineIso).getTime();
  if (Number.isNaN(target)) return '未设置截止时间';

  const diff = target - now.getTime();
  const abs = Math.abs(diff);

  if (diff < 0) {
    if (abs < HOUR_MS) return `已逾期 ${Math.max(1, Math.floor(abs / 60000))} 分钟`;
    if (abs < DAY_MS) return `已逾期 ${Math.floor(abs / HOUR_MS)} 小时`;
    return `已逾期 ${Math.floor(abs / DAY_MS)} 天`;
  }

  if (diff < HOUR_MS) {
    return `仅剩 ${Math.max(1, Math.floor(diff / 60000))} 分钟`;
  }
  if (diff < DAY_MS) {
    const hours = Math.floor(diff / HOUR_MS);
    const mins = Math.floor((diff % HOUR_MS) / 60000);
    return mins > 0 ? `还剩 ${hours} 小时 ${mins} 分` : `还剩 ${hours} 小时`;
  }
  const days = Math.floor(diff / DAY_MS);
  const hours = Math.floor((diff % DAY_MS) / HOUR_MS);
  return hours > 0 && days < 7 ? `还剩 ${days} 天 ${hours} 小时` : `还剩 ${days} 天`;
}

export function sortTasksByDeadline<T extends AssignmentTask>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => {
    const aDone = a.status === 'completed' || a.status === 'archived';
    const bDone = b.status === 'completed' || b.status === 'archived';
    if (aDone !== bDone) {
      return aDone ? 1 : -1;
    }
    if (aDone && bDone) {
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    }
    return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
  });
}
