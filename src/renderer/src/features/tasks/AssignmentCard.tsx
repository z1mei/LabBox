import {
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Pencil,
  Play,
  Presentation
} from 'lucide-react';
import {
  formatRemainingTime,
  getUrgencyBucket,
  type ManagedFileRecord,
  type TaskStatus,
  type TaskWithFiles
} from '@shared/index';
import { formatDateTime } from '../../utils/formatters';

interface AssignmentCardProps {
  task: TaskWithFiles;
  onEdit: () => void;
  onOpenFile: (fileId: string) => void;
  onStartWork: () => void;
  onToggleComplete: (nextStatus: TaskStatus) => void;
}

function renderFileIcon(ext: string) {
  const lower = ext.toLowerCase();
  if (lower === '.ppt' || lower === '.pptx') return <Presentation size={15} />;
  if (['.c', '.cpp', '.h', '.asm', '.s', '.py', '.java', '.js', '.ts', '.sql'].includes(lower)) {
    return <FileCode2 size={15} />;
  }
  if (['.xlsx', '.xls', '.csv'].includes(lower)) return <FileSpreadsheet size={15} />;
  return <FileText size={15} />;
}

export function AssignmentCard({
  task,
  onEdit,
  onOpenFile,
  onStartWork,
  onToggleComplete
}: AssignmentCardProps) {
  const urgency = getUrgencyBucket(task.deadline, task.status);
  const remaining = formatRemainingTime(task.deadline, task.status);
  const isDone = task.status === 'completed' || task.status === 'archived';

  const primaryFile: ManagedFileRecord | undefined =
    task.files.find((f) => f.isPrimary) ??
    task.files.find((f) => f.role === 'work') ??
    task.files.find((f) => f.role === 'source' && f.extension !== '.zip');

  const extraFiles = task.files.filter((f) => f.id !== primaryFile?.id);

  return (
    <article className="assignment-card">
      <div className="card-header-row">
        <div className="card-title-block">
          <div className="card-badges">
            <span className="course-pill">{task.courseName}</span>
            <span className={`status-pill ${urgency}`}>{remaining}</span>
          </div>
          <h3 className="card-exp-title">{task.experimentLabel}</h3>
          {task.notes.trim() && <p className="card-notes-preview">{task.notes.trim()}</p>}
        </div>

        <div className="card-right-actions">
          <div
            className="tabular-nums"
            style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)', fontWeight: 500 }}
          >
            截止 {formatDateTime(task.deadline)}
          </div>
          <div className="card-action-row">
            <button
              type="button"
              className="m3-btn m3-btn-tonal m3-btn-sm"
              onClick={onEdit}
            >
              <Pencil size={13} />
              编辑
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-tonal m3-btn-sm"
              onClick={() => onToggleComplete(isDone ? 'in_progress' : 'completed')}
            >
              <CheckCircle2 size={13} />
              {isDone ? '重开' : '完成'}
            </button>
          </div>
        </div>
      </div>

      {/* Primary homework strip OR empty hint */}
      {primaryFile ? (
        <div className="homework-file-strip">
          <div className="homework-file-main">
            {renderFileIcon(primaryFile.extension)}
            <span className="homework-file-name" title={primaryFile.originalName}>
              {primaryFile.originalName}
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: '1px 7px',
                borderRadius: 99,
                background: 'var(--md-sys-color-primary-container)',
                color: 'var(--md-sys-color-on-primary-container)',
                flexShrink: 0
              }}
            >
              主作业文档
            </span>
            {primaryFile.isFromArchive && (
              <span style={{ fontSize: 11, color: 'var(--md-sys-color-on-surface-variant)', flexShrink: 0 }}>
                压缩包解压
              </span>
            )}
            {primaryFile.missing && (
              <span
                style={{
                  fontSize: 11,
                  color: 'var(--md-sys-color-error)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  flexShrink: 0
                }}
              >
                <AlertTriangle size={12} /> 缺失
              </span>
            )}
          </div>
          <button
            type="button"
            className="m3-btn m3-btn-filled m3-btn-sm"
            onClick={onStartWork}
          >
            <Play size={13} />
            打开写作业
          </button>
        </div>
      ) : (
        task.files.length === 0 && (
          <div className="homework-file-strip">
            <span style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)' }}>
              暂未关联作业文件
            </span>
            <button
              type="button"
              className="m3-btn m3-btn-outlined m3-btn-sm"
              onClick={onEdit}
            >
              去添加文件
            </button>
          </div>
        )
      )}

      {extraFiles.length > 0 && (
        <div className="material-chips-row">
          {extraFiles.slice(0, 6).map((file) => (
            <button
              key={file.id}
              type="button"
              className="material-mini-chip"
              title={`打开材料：${file.originalName}`}
              onClick={() => onOpenFile(file.id)}
            >
              {renderFileIcon(file.extension)}
              <span>{file.originalName}</span>
            </button>
          ))}
          {extraFiles.length > 6 && (
            <button type="button" className="material-mini-chip" onClick={onEdit}>
              +{extraFiles.length - 6} 项材料
            </button>
          )}
        </div>
      )}
    </article>
  );
}
