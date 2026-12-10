import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Paperclip,
  Presentation,
  Trash2,
  X
} from 'lucide-react';
import {
  getUrgencyBucket,
  type EditableFileCategory,
  type ManagedFileRecord,
  type TaskStatus,
  type TaskWithFiles
} from '@shared/index';
import { DeadlinePicker } from '../../design-system/DeadlinePicker';
import { formatFileSize } from '../../utils/formatters';

interface TaskEditModalProps {
  task: TaskWithFiles | null;
  availableCourses: string[];
  showCompletionOption?: boolean;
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
  onAttachFiles: (taskId: string, role: 'material' | 'work') => Promise<void>;
  onSetFileRole: (
    taskId: string,
    fileId: string,
    category: EditableFileCategory
  ) => Promise<void>;
  onDeleteFile: (taskId: string, fileId: string, deleteFromDisk: boolean) => Promise<void>;
  onReveal: (taskId: string, fileId?: string) => Promise<void>;
  onRelinkFile: (taskId: string, fileId: string) => Promise<void>;
  onDeleteTask: (taskId: string, deleteFiles: boolean) => Promise<void>;
}

const CREATE_NEW_COURSE_VALUE = '__CREATE_NEW_COURSE__';

function renderFileIcon(ext: string) {
  const lower = ext.toLowerCase();
  if (lower === '.ppt' || lower === '.pptx') return <Presentation size={15} />;
  if (['.c', '.cpp', '.h', '.asm', '.s', '.py', '.java', '.js', '.ts', '.sql'].includes(lower)) {
    return <FileCode2 size={15} />;
  }
  if (['.xlsx', '.xls', '.csv'].includes(lower)) return <FileSpreadsheet size={15} />;
  return <FileText size={15} />;
}

export function TaskEditModal({
  task,
  availableCourses,
  showCompletionOption = false,
  onClose,
  onUpdateTask,
  onOpenFile,
  onAttachFiles,
  onSetFileRole,
  onDeleteFile,
  onReveal,
  onRelinkFile,
  onDeleteTask
}: TaskEditModalProps) {
  const [courseName, setCourseName] = useState('');
  const [isCreatingCourse, setIsCreatingCourse] = useState(false);
  const [experimentLabel, setExperimentLabel] = useState('');
  const [deadlineIso, setDeadlineIso] = useState('');
  const [notes, setNotes] = useState('');
  const [saveIndicator, setSaveIndicator] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState('');

  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [deleteFileFromDisk, setDeleteFileFromDisk] = useState(true);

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

  const courseOptions = useMemo(() => {
    const merged = new Set(availableCourses.filter(Boolean));
    if (task?.courseName) merged.add(task.courseName);
    if (courseName.trim() && !isCreatingCourse) merged.add(courseName.trim());
    return Array.from(merged).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }, [availableCourses, task?.courseName, courseName, isCreatingCourse]);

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
      setIsCreatingCourse(false);
      setExperimentLabel(task.experimentLabel);
      setDeadlineIso(task.deadline);
      setNotes(task.notes);
      setSaveIndicator('idle');
      setSaveError('');
      setDeletingFileId(null);
      setDeleteFileFromDisk(true);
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
        setSaveError(err instanceof Error ? err.message : '自动保存失败');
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

  const handleRequestClose = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    flushTextFields(courseName, experimentLabel, notes);
    onClose();
  }, [courseName, experimentLabel, notes, flushTextFields, onClose]);

  useEffect(() => {
    if (!task) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleRequestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [task, handleRequestClose]);

  const scheduleTextAutoSave = (nextCourse: string, nextExp: string, nextNotes: string) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      flushTextFields(nextCourse, nextExp, nextNotes);
    }, 450);
  };

  if (!task) return null;

  const isCompleted = task.status === 'completed' || task.status === 'archived';
  const isOverdue = getUrgencyBucket(task.deadline, task.status) === 'overdue';
  const canToggleCompletion = showCompletionOption || isOverdue || isCompleted;

  const hasPrimaryDoc = task.files.some((f) => f.isPrimary);
  const sortedFiles: ManagedFileRecord[] = [...task.files].sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    return a.originalName.localeCompare(b.originalName, 'zh-CN');
  });

  return (
    <div className="modal-backdrop" onClick={handleRequestClose}>
      <div
        className="m3-edit-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="编辑作业"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="edit-dialog-header">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span className="course-pill">{courseName || task.courseName}</span>
              <span style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                {task.semester} 学期
              </span>
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: 18,
                fontWeight: 700,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              编辑作业 · {experimentLabel || task.experimentLabel}
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            <span
              style={{
                fontSize: 12,
                color:
                  saveIndicator === 'error'
                    ? 'var(--md-sys-color-error)'
                    : 'var(--md-sys-color-on-surface-variant)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4
              }}
            >
              {saveIndicator === 'saving' && '正在保存…'}
              {saveIndicator === 'saved' && (
                <>
                  <Check size={13} color="#146c2e" /> 已自动保存
                </>
              )}
              {saveIndicator === 'idle' && '更改自动保存'}
              {saveIndicator === 'error' && (saveError || '自动保存失败')}
            </span>
            <button
              type="button"
              className="m3-btn m3-btn-outlined m3-btn-sm"
              aria-label="关闭"
              onClick={handleRequestClose}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="edit-dialog-body">
          {/* Metadata fields (Auto-save) */}
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="edit-course-select">课程名称</label>
              {!isCreatingCourse ? (
                <select
                  id="edit-course-select"
                  className="m3-input"
                  value={courseOptions.includes(courseName) ? courseName : CREATE_NEW_COURSE_VALUE}
                  onChange={(e) => {
                    const picked = e.target.value;
                    if (picked === CREATE_NEW_COURSE_VALUE) {
                      setIsCreatingCourse(true);
                      setCourseName('');
                    } else {
                      setCourseName(picked);
                      void commitPatch({ id: task.id, courseName: picked });
                    }
                  }}
                >
                  {courseOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value={CREATE_NEW_COURSE_VALUE}>+ 创建新课程名称…</option>
                </select>
              ) : (
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="edit-course-select"
                    className="m3-input"
                    style={{ flex: 1, minWidth: 0 }}
                    autoFocus
                    placeholder="输入新的课程名称…"
                    value={courseName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCourseName(val);
                      scheduleTextAutoSave(val, experimentLabel, notes);
                    }}
                    onBlur={() => {
                      if (courseName.trim()) {
                        flushTextFields(courseName, experimentLabel, notes);
                        setIsCreatingCourse(false);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && courseName.trim()) {
                        flushTextFields(courseName, experimentLabel, notes);
                        setIsCreatingCourse(false);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="m3-btn m3-btn-outlined m3-btn-sm"
                    style={{ height: 40 }}
                    onClick={() => {
                      setCourseName(task.courseName);
                      setIsCreatingCourse(false);
                    }}
                  >
                    取消
                  </button>
                </div>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="edit-exp-label">实验名称</label>
              <input
                id="edit-exp-label"
                className="m3-input"
                value={experimentLabel}
                onChange={(e) => {
                  const val = e.target.value;
                  setExperimentLabel(val);
                  scheduleTextAutoSave(courseName, val, notes);
                }}
                onBlur={() => flushTextFields(courseName, experimentLabel, notes)}
              />
            </div>

            <div className="form-field full">
              <label>Deadline 截止时间</label>
              <DeadlinePicker
                value={deadlineIso}
                onChange={(nextIso) => {
                  setDeadlineIso(nextIso);
                  void commitPatch({ id: task.id, deadline: nextIso });
                }}
              />
            </div>

            {canToggleCompletion && (
              <div className="form-field full">
                <label>完成状态</label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--md-sys-color-outline-variant)',
                    background: 'var(--md-sys-color-surface)',
                    cursor: 'pointer'
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={isCompleted}
                      onChange={(e) =>
                        void commitPatch({
                          id: task.id,
                          status: e.target.checked ? 'completed' : 'in_progress'
                        })
                      }
                    />
                    <CheckCircle2 size={15} color={isCompleted ? '#146c2e' : '#5f6368'} />
                    已完成
                  </span>
                  {isCompleted ? (
                    <span className="status-pill completed" style={{ fontSize: 11, padding: '2px 8px' }}>
                      已完成
                    </span>
                  ) : isOverdue ? (
                    <span className="status-pill overdue" style={{ fontSize: 11, padding: '2px 8px' }}>
                      已逾期归档
                    </span>
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                      进行中
                    </span>
                  )}
                </label>
              </div>
            )}

            <div className="form-field full">
              <label htmlFor="edit-notes">备注说明</label>
              <textarea
                id="edit-notes"
                className="m3-textarea"
                placeholder="例如：要求交 PDF、实验报告格式或验收注意事项…"
                value={notes}
                onChange={(e) => {
                  const val = e.target.value;
                  setNotes(val);
                  scheduleTextAutoSave(courseName, experimentLabel, val);
                }}
                onBlur={() => flushTextFields(courseName, experimentLabel, notes)}
              />
            </div>
          </div>

          {/* Direct Homework Directory Files (Add / Delete / Classify Primary vs Material) */}
          <div className="section-card" style={{ marginBottom: 0 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 12
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>作业文件与材料管理</div>
                <div
                  style={{
                    fontSize: 12,
                    color: 'var(--md-sys-color-on-surface-variant)',
                    marginTop: 2,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                  title={task.absoluteTaskDir}
                >
                  {task.relativeTaskDir}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  className="m3-btn m3-btn-outlined m3-btn-sm"
                  onClick={() => void onReveal(task.id)}
                >
                  <FolderOpen size={13} />
                  打开目录
                </button>
                <button
                  type="button"
                  className="m3-btn m3-btn-tonal m3-btn-sm"
                  onClick={() => void onAttachFiles(task.id, hasPrimaryDoc ? 'material' : 'work')}
                >
                  <Paperclip size={13} />
                  添加文件
                </button>
              </div>
            </div>

            {sortedFiles.length === 0 ? (
              <div
                style={{
                  fontSize: 13,
                  color: 'var(--md-sys-color-on-surface-variant)',
                  padding: '12px 0'
                }}
              >
                当前目录还没有文件，点击右上角「添加文件」即可导入。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {sortedFiles.map((file) => {
                  const isDeletingThis = deletingFileId === file.id;
                  return (
                    <div
                      key={file.id}
                      className="edit-file-row"
                      style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                          {renderFileIcon(file.extension)}
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: 13,
                                fontWeight: 600,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }}
                              title={file.originalName}
                            >
                              {file.originalName}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: 'var(--md-sys-color-on-surface-variant)',
                                display: 'flex',
                                gap: 8,
                                marginTop: 2
                              }}
                            >
                              <span>{formatFileSize(file.sizeBytes)}</span>
                              {file.isFromArchive && <span>压缩包解压</span>}
                              {file.missing && (
                                <span
                                  style={{
                                    color: 'var(--md-sys-color-error)',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 3
                                  }}
                                >
                                  <AlertTriangle size={11} /> 文件缺失
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                          <div className="file-role-segmented" role="group" aria-label="文件用途">
                            <button
                              type="button"
                              className={`file-role-btn ${file.isPrimary ? 'active' : ''}`}
                              onClick={() => {
                                if (!file.isPrimary) {
                                  void onSetFileRole(task.id, file.id, 'primary_work');
                                }
                              }}
                            >
                              主作业文档
                            </button>
                            <button
                              type="button"
                              className={`file-role-btn ${!file.isPrimary ? 'active' : ''}`}
                              onClick={() => {
                                if (file.isPrimary || file.role !== 'material') {
                                  void onSetFileRole(task.id, file.id, 'material');
                                }
                              }}
                            >
                              材料
                            </button>
                          </div>

                          <button
                            type="button"
                            className="m3-btn m3-btn-outlined m3-btn-sm"
                            title="在文件夹中定位"
                            onClick={() => void onReveal(task.id, file.id)}
                          >
                            <FolderOpen size={13} />
                          </button>
                          {file.missing ? (
                            <button
                              type="button"
                              className="m3-btn m3-btn-danger m3-btn-sm"
                              onClick={() => void onRelinkFile(task.id, file.id)}
                            >
                              重新定位
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="m3-btn m3-btn-filled m3-btn-sm"
                              onClick={() => void onOpenFile(task.id, file.id)}
                            >
                              <ExternalLink size={13} />
                              打开
                            </button>
                          )}
                          <button
                            type="button"
                            className="m3-btn m3-btn-outlined m3-btn-sm"
                            style={{ color: 'var(--md-sys-color-error)' }}
                            title="删除此文件"
                            onClick={() => {
                              setDeletingFileId(isDeletingThis ? null : file.id);
                              setDeleteFileFromDisk(true);
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {isDeletingThis && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            paddingTop: 8,
                            borderTop: '1px dashed var(--md-sys-color-outline-variant)'
                          }}
                        >
                          <label
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              fontSize: 12,
                              color: 'var(--md-sys-color-on-surface-variant)',
                              cursor: 'pointer'
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={deleteFileFromDisk}
                              onChange={(e) => setDeleteFileFromDisk(e.target.checked)}
                            />
                            同时删除本地文件
                          </label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="m3-btn m3-btn-danger m3-btn-sm"
                              onClick={() => {
                                setDeletingFileId(null);
                                void onDeleteFile(task.id, file.id, deleteFileFromDisk);
                              }}
                            >
                              确认删除
                            </button>
                            <button
                              type="button"
                              className="m3-btn m3-btn-outlined m3-btn-sm"
                              onClick={() => setDeletingFileId(null)}
                            >
                              取消
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Delete task bar */}
          <div
            style={{
              paddingTop: 12,
              borderTop: '1px solid var(--md-sys-color-outline-variant)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12
            }}
          >
            {!confirmDelete ? (
              <button
                type="button"
                className="m3-btn m3-btn-text m3-btn-sm"
                style={{ color: 'var(--md-sys-color-error)' }}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={14} />
                删除此作业
              </button>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    cursor: 'pointer'
                  }}
                >
                  <input
                    type="checkbox"
                    checked={deleteDiskFiles}
                    onChange={(e) => setDeleteDiskFiles(e.target.checked)}
                  />
                  同时删除本地文件夹
                </label>
                <button
                  type="button"
                  className="m3-btn m3-btn-danger m3-btn-sm"
                  onClick={() => void onDeleteTask(task.id, deleteDiskFiles)}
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
            )}

            <button
              type="button"
              className="m3-btn m3-btn-outlined m3-btn-sm"
              onClick={handleRequestClose}
            >
              关闭
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
