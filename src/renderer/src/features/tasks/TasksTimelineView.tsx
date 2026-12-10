import { useMemo } from 'react';
import { CalendarClock } from 'lucide-react';
import { getUrgencyBucket, type TaskStatus, type TaskWithFiles } from '@shared/index';
import { AssignmentCard } from './AssignmentCard';

interface TasksTimelineViewProps {
  tasks: TaskWithFiles[];
  searchQuery: string;
  currentSemester: string;
  onEditTask: (taskId: string) => void;
  onOpenFile: (taskId: string, fileId: string) => void;
  onStartWork: (taskId: string) => void;
  onToggleComplete: (taskId: string, nextStatus: TaskStatus) => void;
}

export function TasksTimelineView({
  tasks,
  searchQuery,
  currentSemester,
  onEditTask,
  onOpenFile,
  onStartWork,
  onToggleComplete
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
      <div className="page-header">
        <h1 className="page-title">作业时间轴</h1>
      </div>

      {orderedActiveTasks.length === 0 ? (
        <div className="empty-state">
          <CalendarClock size={38} className="empty-state-icon" />
          <h3 className="empty-state-title">
            {tasks.length === 0 ? '暂无作业' : '暂无进行中的未过期作业'}
          </h3>
          <p className="empty-state-desc">
            {tasks.length === 0
              ? '点击右上角「导入作业」、拖入或复制粘贴文件即可添加'
              : '已过期或已完成的作业已归档至「课程树」'}
          </p>
        </div>
      ) : (
        orderedActiveTasks.map((task) => (
          <AssignmentCard
            key={task.id}
            task={task}
            onEdit={() => onEditTask(task.id)}
            onOpenFile={(fileId) => onOpenFile(task.id, fileId)}
            onStartWork={() => onStartWork(task.id)}
            onToggleComplete={(next) => onToggleComplete(task.id, next)}
          />
        ))
      )}
    </div>
  );
}
