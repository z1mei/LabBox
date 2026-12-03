import { useMemo } from 'react';
import { CalendarClock } from 'lucide-react';
import { getUrgencyBucket, type TaskStatus, type TaskWithFiles } from '@shared/index';
import { AssignmentCard } from './AssignmentCard';

interface TasksTimelineViewProps {
  tasks: TaskWithFiles[];
  searchQuery: string;
  currentSemester: string;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onOpenFile: (taskId: string, fileId: string) => void;
  onStartWork: (taskId: string) => void;
  onToggleComplete: (taskId: string, nextStatus: TaskStatus) => void;
  onRevealFolder: (taskId: string) => void;
}

export function TasksTimelineView({
  tasks,
  searchQuery,
  currentSemester,
  selectedTaskId,
  onSelectTask,
  onOpenFile,
  onStartWork,
  onToggleComplete,
  onRevealFolder
}: TasksTimelineViewProps) {
  const orderedActiveTasks = useMemo(() => {
    const now = new Date();
    const q = searchQuery.trim().toLowerCase();

    return tasks
      .filter((t) => {
        if (currentSemester !== 'ALL' && t.semester !== currentSemester) return false;
        if (t.status === 'completed' || t.status === 'archived') return false;
        // 过期作业不在时间轴显示，归档在课程树中查看
        if (getUrgencyBucket(t.deadline, t.status, now) === 'overdue') return false;

        if (!q) return true;
        const inMeta =
          t.courseName.toLowerCase().includes(q) ||
          t.experimentLabel.toLowerCase().includes(q) ||
          t.notes.toLowerCase().includes(q);
        const inFiles = t.files.some((f) => f.originalName.toLowerCase().includes(q));
        return inMeta || inFiles;
      })
      .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime());
  }, [tasks, currentSemester, searchQuery]);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>作业时间轴</h1>
      </div>

      {orderedActiveTasks.length === 0 ? (
        <div className="empty-state">
          <CalendarClock size={40} color="#0B57D0" style={{ marginBottom: 10 }} />
          <h3 style={{ margin: '0 0 6px', fontSize: 17 }}>
            {tasks.length === 0 ? '暂无作业' : '暂无进行中的未过期作业'}
          </h3>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)' }}>
            {tasks.length === 0
              ? '点击右上角「导入作业」或拖入文件即可添加'
              : '已过期或已完成的作业已归档至「课程树」'}
          </p>
        </div>
      ) : (
        orderedActiveTasks.map((task) => (
          <AssignmentCard
            key={task.id}
            task={task}
            selected={task.id === selectedTaskId}
            onSelect={() => onSelectTask(task.id)}
            onOpenFile={(fileId) => onOpenFile(task.id, fileId)}
            onStartWork={() => onStartWork(task.id)}
            onToggleComplete={(next) => onToggleComplete(task.id, next)}
            onRevealFolder={() => onRevealFolder(task.id)}
          />
        ))
      )}
    </div>
  );
}
