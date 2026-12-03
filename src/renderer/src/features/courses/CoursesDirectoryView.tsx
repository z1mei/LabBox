import { useMemo } from 'react';
import { BookOpen, FolderOpen, Play } from 'lucide-react';
import { getUrgencyBucket, type TaskWithFiles } from '@shared/index';
import { formatDateTime, getStatusLabel } from '../../utils/formatters';

interface CoursesDirectoryViewProps {
  tasks: TaskWithFiles[];
  currentSemester: string;
  onSelectTask: (taskId: string) => void;
  onStartWork: (taskId: string) => void;
  onRevealFolder: (taskId: string) => void;
}

export function CoursesDirectoryView({
  tasks,
  currentSemester,
  onSelectTask,
  onStartWork,
  onRevealFolder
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
      <div style={{ marginBottom: 16 }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>课程目录</h1>
      </div>

      {coursesMap.length === 0 ? (
        <div className="empty-state">
          <BookOpen size={36} color="#0B57D0" style={{ marginBottom: 8 }} />
          <h3 style={{ margin: 0 }}>当前学期暂无课程作业</h3>
        </div>
      ) : (
        coursesMap.map(([courseName, list]) => {
          const doneCount = list.filter(
            (t) => t.status === 'completed' || t.status === 'archived'
          ).length;
          const pct = Math.round((doneCount / list.length) * 100);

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
                    <h3 style={{ margin: 0, fontSize: 16 }}>{courseName}</h3>
                    <div style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                      共 {list.length} 项任务 · 已完成 {doneCount} 项（{pct}%）
                    </div>
                  </div>
                </div>
                <div
                  style={{
                    width: 120,
                    height: 8,
                    borderRadius: 99,
                    background: 'var(--md-sys-color-surface-container-high)',
                    overflow: 'hidden'
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: '100%',
                      background: 'var(--md-sys-color-primary)'
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {list.map((task) => {
                  const urgency = getUrgencyBucket(task.deadline, task.status);
                  const isOverdue = urgency === 'overdue';
                  return (
                  <div
                    key={task.id}
                    onClick={() => onSelectTask(task.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '10px 14px',
                      borderRadius: 12,
                      background: 'var(--md-sys-color-surface)',
                      border: '1px solid var(--md-sys-color-outline-variant)',
                      cursor: 'pointer'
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
                    <div
                      style={{ display: 'flex', gap: 6, flexShrink: 0 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="m3-btn m3-btn-outlined m3-btn-sm"
                        onClick={() => onRevealFolder(task.id)}
                      >
                        <FolderOpen size={13} />
                        文件夹
                      </button>
                      <button
                        type="button"
                        className="m3-btn m3-btn-tonal m3-btn-sm"
                        onClick={() => onStartWork(task.id)}
                      >
                        <Play size={13} />
                        打开作答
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
