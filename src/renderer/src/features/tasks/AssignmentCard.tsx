import {
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Lock,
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
import { formatDateTime, getStatusLabel } from '../../utils/formatters';

interface AssignmentCardProps {
  task: TaskWithFiles;
  selected: boolean;
  onSelect: () => void;
  onOpenFile: (fileId: string) => void;
  onStartWork: () => void;
  onToggleComplete: (nextStatus: TaskStatus) => void;
  onRevealFolder: () => void;
}

function renderFileIcon(ext: string) {
  if (ext === '.ppt' || ext === '.pptx') return <Presentation size={14} />;
  if (['.c', '.cpp', '.h', '.asm', '.s', '.py', '.java', '.js', '.ts', '.sql'].includes(ext)) {
    return <FileCode2 size={14} />;
  }
  if (['.xlsx', '.xls', '.csv'].includes(ext)) return <FileSpreadsheet size={14} />;
  return <FileText size={14} />;
}

export function AssignmentCard({
  task,
  selected,
  onSelect,
  onOpenFile,
  onStartWork,
  onToggleComplete,
  onRevealFolder
}: AssignmentCardProps) {
  const urgency = getUrgencyBucket(task.deadline, task.status);
  const remaining = formatRemainingTime(task.deadline, task.status);

  const sourceFiles = task.files.filter((f) => f.role === 'source');
  const primarySource: ManagedFileRecord | undefined =
    sourceFiles.find((f) => f.isPrimary) ?? sourceFiles[0];
  const extraMaterials = task.files.filter(
    (f) => f.role === 'material' || (f.role === 'source' && f.id !== primarySource?.id)
  );
  const workFiles = task.files.filter((f) => f.role === 'work');
  const primaryWork = workFiles.find((f) => f.isPrimary) ?? workFiles[0];

  const isDone = task.status === 'completed' || task.status === 'archived';

  return (
    <div
      className={`assignment-card ${selected ? 'selected' : ''}`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onSelect();
      }}
    >
      <div className="card-header-row">
        <div className="card-title-block">
          <div className="card-badges">
            <span className="course-pill">{task.courseName}</span>
            <span className={`status-pill ${urgency}`}>{remaining}</span>
            <span
              style={{
                fontSize: 12,
                color: 'var(--md-sys-color-on-surface-variant)',
                fontWeight: 500
              }}
            >
              {getStatusLabel(task.status)}
            </span>
          </div>
          <h3 className="card-exp-title">{task.experimentLabel}</h3>
        </div>

        <div className="card-deadline-meta" onClick={(e) => e.stopPropagation()}>
          <div
            className="tabular-nums"
            style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}
          >
            DDL: {formatDateTime(task.deadline)}
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6, justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="m3-btn m3-btn-outlined m3-btn-sm"
              title="打开本地规范目录"
              onClick={onRevealFolder}
            >
              <FolderOpen size={13} />
            </button>
            <button
              type="button"
              className={`m3-btn m3-btn-sm ${isDone ? 'm3-btn-outlined' : 'm3-btn-text'}`}
              onClick={() => onToggleComplete(isDone ? 'in_progress' : 'completed')}
            >
              <CheckCircle2 size={13} />
              {isDone ? '标为未完成' : '标记完成'}
            </button>
          </div>
        </div>
      </div>

      {/* Signature Element: Twin-Track File Tree */}
      <div className="twin-track" onClick={(e) => e.stopPropagation()}>
        {/* Track 1: Source File (Read-only preservation) */}
        <div className="track-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span className="track-label-badge source">源</span>
            <Lock size={13} color="#5f6368" />
            <span
              style={{
                fontSize: 13,
                fontWeight: 500,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {primarySource ? primarySource.originalName : '暂无源文件'}
            </span>
            {primarySource?.isFromArchive && (
              <span style={{ fontSize: 11, color: 'var(--md-sys-color-primary)' }}>压缩包解压</span>
            )}
            {primarySource?.missing && (
              <span style={{ fontSize: 11, color: 'var(--md-sys-color-error)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <AlertTriangle size={12} /> 缺失
              </span>
            )}
          </div>
          {primarySource && (
            <button
              type="button"
              className="m3-btn m3-btn-outlined m3-btn-sm"
              onClick={() => onOpenFile(primarySource.id)}
            >
              查看原件
            </button>
          )}
        </div>

        {/* Supporting materials (PPT / ASM / C / extracted archive items) */}
        {extraMaterials.length > 0 && (
          <div className="material-chips-row">
            {extraMaterials.slice(0, 6).map((mat) => (
              <button
                key={mat.id}
                type="button"
                className="material-mini-chip"
                title={`点击打开配套资料：${mat.originalName}`}
                onClick={() => onOpenFile(mat.id)}
              >
                {renderFileIcon(mat.extension)}
                <span>{mat.originalName}</span>
              </button>
            ))}
            {extraMaterials.length > 6 && (
              <span style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)', alignSelf: 'center' }}>
                +{extraMaterials.length - 6} 个资料（右侧详情查看）
              </span>
            )}
          </div>
        )}

        {/* Track 2: Work File (Student Draft / Completed Report) */}
        <div className="track-row work-track">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span className="track-label-badge work">作</span>
            <span
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: primaryWork ? 'var(--md-sys-color-on-surface)' : 'var(--md-sys-color-on-surface-variant)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {primaryWork
                ? `${primaryWork.originalName}${workFiles.length > 1 ? `（共 ${workFiles.length} 份）` : ''}`
                : '尚未开始作答'}
            </span>
          </div>
          <button type="button" className="m3-btn m3-btn-filled m3-btn-sm" onClick={onStartWork}>
            <Play size={13} />
            {primaryWork ? '继续做作业' : '开始做作业'}
          </button>
        </div>
      </div>
    </div>
  );
}
