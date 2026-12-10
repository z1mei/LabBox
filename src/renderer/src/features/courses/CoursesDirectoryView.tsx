import { useMemo } from 'react';
import { BookOpen, FolderOpen, Pencil, Play } from 'lucide-react';
import { getUrgencyBucket, type TaskWithFiles } from '@shared/index';
import { formatDateTime, getStatusLabel } from '../../utils/formatters';

interface CoursesDirectoryViewProps {
  tasks: TaskWithFiles[];
  currentSemester: string;
  onEditTask: (taskId: string) => void;
  onStartWork: (taskId: string) => void;
  onOpenCourseFolder: (sampleTaskId: string) => void;
}

export function CoursesDirectoryView({
  tasks,
  currentSemester,
  onEditTask,
  onStartWork,
  onOpenCourseFolder
}: CoursesDirectoryViewProps) {
  const scoped = useMemo(
    () =>
      currentSemester === 'ALL' ? tasks : tasks.filter((t) => t.semester === currentSemester),
    [tasks, currentSemester]
  );

  const coursesMap = useMemo(() => {
    const map = new Map<string, TaskWithFiles[]>();
    for (const t of scoped) {
      const list = map.get(t.courseName) ?? [];
      list.push(t);
      map.set(t.courseName, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b, 'zh-CN'));
  }, [scoped]);

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">课程树</h1>
      </div>

      {coursesMap.length === 0 ? (
        <div className="empty-state">
          <BookOpen size={38} className="empty-state-icon" />
          <h3 className="empty-state-title">当前学期暂无课程作业</h3>
        </div>
      ) : (
        coursesMap.map(([courseName, list]) => {
          const doneCount = list.filter(
            (t) => t.status === 'completed' || t.status === 'archived'
          ).length;

          return (
            <div key={courseName} className="section-card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 12
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      background: 'var(--md-sys-color-primary-container)',
                      color: 'var(--md-sys-color-on-primary-container)',
                      display: 'grid',
                      placeItems: 'center'
                    }}
                  >
                    <BookOpen size={17} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, lineHeight: 1.35 }}>
                      {courseName}
                    </h3>
                    <div style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                      共 {list.length} 项任务 · 已完成 {doneCount} 项
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="m3-btn m3-btn-outlined m3-btn-sm"
                  onClick={() => onOpenCourseFolder(list[0].id)}
                >
                  <FolderOpen size={14} />
                  打开文件夹
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {list.map((task) => {
                  const urgency = getUrgencyBucket(task.deadline, task.status);
                  const isOverdue = urgency === 'overdue';
                  return (
                  <div
                    key={task.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '10px 14px',
                      borderRadius: 12,
                      background: 'var(--md-sys-color-surface)',
                      border: '1px solid var(--md-sys-color-outline-variant)'
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontWeight: 600, fontSize: 14 }}>{task.experimentLabel}</span>
                        {isOverdue && (
                          <span className="status-pill overdue" style={{ fontSize: 11, padding: '1px 8px' }}>
                            已逾期归档
                          </span>
                        )}
                      </div>
                      <div
                        className="tabular-nums"
                        style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}
                      >
                        {task.semester} · {getStatusLabel(task.status)} · DDL:{' '}
                        {formatDateTime(task.deadline)} · {task.files.length} 个托管文件
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="m3-btn m3-btn-tonal m3-btn-sm"
                        onClick={() => onEditTask(task.id)}
                      >
                        <Pencil size={13} />
                        编辑
                      </button>
                      <button
                        type="button"
                        className="m3-btn m3-btn-filled m3-btn-sm"
                        onClick={() => onStartWork(task.id)}
                      >
                        <Play size={13} />
                        打开写作业
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
