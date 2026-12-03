import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  FolderOpen,
  Paperclip,
  Play,
  Trash2,
  X
} from 'lucide-react';
import type { ManagedFileRecord, TaskStatus, TaskWithFiles } from '@shared/index';
import { DeadlinePicker } from '../../design-system/DeadlinePicker';
import { formatFileSize } from '../../utils/formatters';

interface TaskDetailSheetProps {
  task: TaskWithFiles | null;
  onClose: () => void;
  onUpdateTask: (
    patch: {
      id: string;
      courseName?: string;
      experimentLabel?: string;
      deadline?: string;
      status?: TaskStatus;
      notes?: string;
    },
    silent?: boolean
  ) => Promise<void>;
  onOpenFile: (taskId: string, fileId: string) => Promise<void>;
  onStartWork: (taskId: string, templateFileId?: string) => Promise<void>;
  onCopyMaterialToWork: (taskId: string, materialFileId: string) => Promise<void>;
  onAttachFiles: (taskId: string, role: 'material' | 'work') => Promise<void>;
  onReveal: (taskId: string, fileId?: string) => Promise<void>;
  onRelinkFile: (taskId: string, fileId: string) => Promise<void>;
  onDeleteTask: (taskId: string, deleteFiles: boolean) => Promise<void>;
}

const CODE_LIKE_EXTS = new Set([
  '.c',
  '.cpp',
  '.h',
  '.hpp',
  '.asm',
  '.s',
  '.py',
  '.java',
  '.js',
  '.ts',
  '.sql',
  '.m',
  '.v',
  '.vhdl'
]);

const STATUS_OPTIONS: Array<{ value: TaskStatus; label: string }> = [
  { value: 'not_started', label: '未开始' },
  { value: 'in_progress', label: '进行中' },
  { value: 'completed', label: '已完成' },
  { value: 'archived', label: '已归档' }
];

export function TaskDetailSheet({
  task,
  onClose,
  onUpdateTask,
  onOpenFile,
  onStartWork,
  onCopyMaterialToWork,
  onAttachFiles,
  onReveal,
  onRelinkFile,
  onDeleteTask
}: TaskDetailSheetProps) {
  const [courseName, setCourseName] = useState('');
  const [experimentLabel, setExperimentLabel] = useState('');
  const [deadlineIso, setDeadlineIso] = useState('');
  const [notes, setNotes] = useState('');
  const [saveIndicator, setSaveIndicator] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteDiskFiles, setDeleteDiskFiles] = useState(false);

  const syncedRef = useRef<{
    taskId: string;
    courseName: string;
    experimentLabel: string;
    notes: string;
  } | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!task) {
      syncedRef.current = null;
      return;
    }

    const isSameTask = syncedRef.current?.taskId === task.id;
    if (!isSameTask) {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      setCourseName(task.courseName);
      setExperimentLabel(task.experimentLabel);
      setDeadlineIso(task.deadline);
      setNotes(task.notes);
      setSaveIndicator('idle');
      setSaveError('');
      setConfirmDelete(false);
      setDeleteDiskFiles(false);
      syncedRef.current = {
        taskId: task.id,
        courseName: task.courseName,
        experimentLabel: task.experimentLabel,
        notes: task.notes
      };
    } else {
      setDeadlineIso(task.deadline);
    }
  }, [task]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (savedFadeTimerRef.current) clearTimeout(savedFadeTimerRef.current);
    };
  }, []);

  const commitPatch = useCallback(
    async (patch: {
      id: string;
      courseName?: string;
      experimentLabel?: string;
      deadline?: string;
      status?: TaskStatus;
      notes?: string;
    }) => {
      setSaveIndicator('saving');
      setSaveError('');
      try {
        await onUpdateTask(patch, true);
        if (syncedRef.current && syncedRef.current.taskId === patch.id) {
          if (patch.courseName !== undefined) syncedRef.current.courseName = patch.courseName;
          if (patch.experimentLabel !== undefined) {
            syncedRef.current.experimentLabel = patch.experimentLabel;
          }
          if (patch.notes !== undefined) syncedRef.current.notes = patch.notes;
        }
        setSaveIndicator('saved');
        if (savedFadeTimerRef.current) clearTimeout(savedFadeTimerRef.current);
        savedFadeTimerRef.current = setTimeout(() => {
          setSaveIndicator((curr) => (curr === 'saved' ? 'idle' : curr));
        }, 1800);
      } catch (err) {
        setSaveIndicator('error');
        setSaveError(err instanceof Error ? err.message : '保存失败');
      }
    },
    [onUpdateTask]
  );

  const flushTextFields = useCallback(
    (nextCourse: string, nextExp: string, nextNotes: string) => {
      if (!task || !syncedRef.current || syncedRef.current.taskId !== task.id) return;
      const trimmedCourse = nextCourse.trim();
      const trimmedExp = nextExp.trim();
      if (!trimmedCourse || !trimmedExp) return;

      const patch: {
        id: string;
        courseName?: string;
        experimentLabel?: string;
        notes?: string;
      } = { id: task.id };

      let dirty = false;
      if (trimmedCourse !== syncedRef.current.courseName) {
        patch.courseName = trimmedCourse;
        dirty = true;
      }
      if (trimmedExp !== syncedRef.current.experimentLabel) {
        patch.experimentLabel = trimmedExp;
        dirty = true;
      }
      if (nextNotes !== syncedRef.current.notes) {
        patch.notes = nextNotes;
        dirty = true;
      }
      if (dirty) {
        void commitPatch(patch);
      }
    },
    [task, commitPatch]
  );

  const scheduleTextAutoSave = (nextCourse: string, nextExp: string, nextNotes: string) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      flushTextFields(nextCourse, nextExp, nextNotes);
    }, 450);
  };

  if (!task) return null;

  const sourceFiles = task.files.filter((f) => f.role === 'source');
  const materialFiles = task.files.filter((f) => f.role === 'material');
  const workFiles = task.files.filter((f) => f.role === 'work');

  const renderFileItem = (file: ManagedFileRecord, actions: 'source' | 'material' | 'work') => (
    <div
      key={file.id}
      style={{
        padding: '10px 12px',
        borderRadius: 10,
        border: '1px solid var(--md-sys-color-outline-variant)',
        background: 'var(--md-sys-color-surface)',
        marginBottom: 8
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13, wordBreak: 'break-all' }}>
            {file.originalName}
          </div>
          <div style={{ fontSize: 11, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 2 }}>
            {file.relativePath} · {formatFileSize(file.sizeBytes)}
          </div>
          {file.missing && (
            <div style={{ fontSize: 11, color: 'var(--md-sys-color-error)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
              <AlertTriangle size={12} /> 磁盘文件已缺失
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
        {file.missing ? (
          <button
            type="button"
            className="m3-btn m3-btn-tonal m3-btn-sm"
            onClick={() => onRelinkFile(task.id, file.id)}
          >
            重新定位文件
          </button>
        ) : (
          <>
            <button
              type="button"
              className="m3-btn m3-btn-outlined m3-btn-sm"
              onClick={() => onOpenFile(task.id, file.id)}
            >
              <ExternalLink size={12} />
              打开
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-text m3-btn-sm"
              onClick={() => onReveal(task.id, file.id)}
            >
              <FolderOpen size={12} />
              定位
            </button>
            {actions === 'source' && file.extension === '.docx' && (
              <button
                type="button"
                className="m3-btn m3-btn-tonal m3-btn-sm"
                onClick={() => onStartWork(task.id, file.id)}
              >
                <Play size={12} />
                以此模板新建作答
              </button>
            )}
            {actions === 'material' && CODE_LIKE_EXTS.has(file.extension) && (
              <button
                type="button"
                className="m3-btn m3-btn-tonal m3-btn-sm"
                onClick={() => onCopyMaterialToWork(task.id, file.id)}
              >
                <Copy size={12} />
                复制到 work/ 编辑
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );

  return (
    <aside className="m3-side-sheet" aria-label="作业详情">
      <div
        style={{
          padding: '16px 20px',
          borderBottom: '1px solid var(--md-sys-color-outline-variant)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--md-sys-color-primary)', fontWeight: 600 }}>
              {task.semester}
            </span>
            {saveIndicator === 'saving' && (
              <span style={{ fontSize: 11, color: 'var(--md-sys-color-on-surface-variant)' }}>
                正在保存…
              </span>
            )}
            {saveIndicator === 'saved' && (
              <span
                style={{
                  fontSize: 11,
                  color: 'var(--md-sys-color-tertiary)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 2
                }}
              >
                <Check size={12} />
                已自动保存
              </span>
            )}
          </div>
          <h3 style={{ margin: '2px 0 0', fontSize: 16 }}>作业详情</h3>
        </div>
        <button type="button" className="m3-btn m3-btn-text" onClick={onClose} aria-label="关闭侧边栏">
          <X size={18} />
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
        {saveIndicator === 'error' && (
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 8,
              background: 'var(--md-sys-color-error-container)',
              color: 'var(--md-sys-color-on-error-container)',
              fontSize: 12,
              marginBottom: 12
            }}
          >
            {saveError}
          </div>
        )}

        {/* Basic Metadata Editor (Auto-saved) */}
        <div className="form-grid" style={{ gridTemplateColumns: '1fr', gap: 12, marginBottom: 18 }}>
          <div className="form-field">
            <label>课程名称</label>
            <input
              className="m3-input"
              value={courseName}
              onChange={(e) => {
                const v = e.target.value;
                setCourseName(v);
                scheduleTextAutoSave(v, experimentLabel, notes);
              }}
              onBlur={() => {
                if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
                flushTextFields(courseName, experimentLabel, notes);
              }}
            />
          </div>
          <div className="form-field">
            <label>实验名称</label>
            <input
              className="m3-input"
              value={experimentLabel}
              onChange={(e) => {
                const v = e.target.value;
                setExperimentLabel(v);
                scheduleTextAutoSave(courseName, v, notes);
              }}
              onBlur={() => {
                if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
                flushTextFields(courseName, experimentLabel, notes);
              }}
            />
          </div>
          <div className="form-field">
            <label>Deadline</label>
            <DeadlinePicker
              value={deadlineIso || task.deadline}
              onChange={(nextIso) => {
                setDeadlineIso(nextIso);
                void commitPatch({ id: task.id, deadline: nextIso });
              }}
            />
          </div>
          <div className="form-field">
            <label>当前状态</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`m3-chip ${task.status === opt.value ? 'selected' : ''}`}
                  style={{ height: 30, fontSize: 12, padding: '0 12px' }}
                  onClick={() => void commitPatch({ id: task.id, status: opt.value })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="form-field">
            <label>备注</label>
            <textarea
              className="m3-textarea"
              placeholder="补充提交要求或说明…"
              value={notes}
              onChange={(e) => {
                const v = e.target.value;
                setNotes(v);
                scheduleTextAutoSave(courseName, experimentLabel, v);
              }}
              onBlur={() => {
                if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
                flushTextFields(courseName, experimentLabel, notes);
              }}
            />
          </div>
          <div>
            <button
              type="button"
              className="m3-btn m3-btn-outlined m3-btn-sm"
              onClick={() => onReveal(task.id)}
            >
              <FolderOpen size={13} />
              打开任务目录
            </button>
          </div>
        </div>

        {/* Work Files */}
        <div style={{ marginBottom: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontWeight: 700, fontSize: 13 }}>我的作答文件（work/）</span>
            <button
              type="button"
              className="m3-btn m3-btn-text m3-btn-sm"
              onClick={() => onAttachFiles(task.id, 'work')}
            >
              <Paperclip size={13} />
              挂载已完成/草稿
            </button>
          </div>
          {workFiles.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)', padding: '8px 0' }}>
              暂无作答文件
            </div>
          ) : (
            workFiles.map((f) => renderFileItem(f, 'work'))
          )}
        </div>

        {/* Source Files */}
        <div style={{ marginBottom: 18 }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>
            源实验报告与压缩包原件（source/）
          </div>
          {sourceFiles.map((f) => renderFileItem(f, 'source'))}
        </div>

        {/* Supporting Materials */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontWeight: 700, fontSize: 13 }}>
              配套实验资料（PPT / 源码 / 数据）
            </span>
            <button
              type="button"
              className="m3-btn m3-btn-text m3-btn-sm"
              onClick={() => onAttachFiles(task.id, 'material')}
            >
              <Paperclip size={13} />
              补充资料
            </button>
          </div>
          {materialFiles.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
              暂无额外配套资料。
            </div>
          ) : (
            materialFiles.map((f) => renderFileItem(f, 'material'))
          )}
        </div>

        {/* Danger Zone */}
        <div style={{ borderTop: '1px solid var(--md-sys-color-outline-variant)', paddingTop: 14 }}>
          {!confirmDelete ? (
            <button
              type="button"
              className="m3-btn m3-btn-text m3-btn-sm"
              style={{ color: 'var(--md-sys-color-error)' }}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={13} />
              删除该作业记录
            </button>
          ) : (
            <div className="section-card" style={{ padding: 12, background: '#fdf3f2' }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>确认删除该作业？</div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, marginBottom: 10 }}>
                <input
                  type="checkbox"
                  checked={deleteDiskFiles}
                  onChange={(e) => setDeleteDiskFiles(e.target.checked)}
                />
                同时删除本地磁盘上的该实验文件夹
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="m3-btn m3-btn-danger m3-btn-sm"
                  onClick={() => onDeleteTask(task.id, deleteDiskFiles)}
                >
                  确认删除
                </button>
                <button
                  type="button"
                  className="m3-btn m3-btn-outlined m3-btn-sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  取消
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
