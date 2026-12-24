import { useState } from 'react';
import { Check, Inbox, RefreshCw, Sparkles, XCircle } from 'lucide-react';
import type {
  AcceptSnifferInput,
  AppSettings,
  SnifferEventItem,
  TaskWithFiles
} from '@shared/index';
import { DeadlinePicker } from '../../design-system/DeadlinePicker';
import { defaultDeadlineIso, formatDateTime, formatFileSize } from '../../utils/formatters';
import { WeChatPathGuide } from './WeChatPathGuide';

const CREATE_NEW_COURSE_VALUE = '__CREATE_NEW_COURSE__';

interface SnifferInboxViewProps {
  events: SnifferEventItem[];
  tasks: TaskWithFiles[];
  availableCourses: string[];
  settings: AppSettings;
  onScanNow: () => Promise<void>;
  onAccept: (input: AcceptSnifferInput) => Promise<void>;
  onIgnore: (eventId: string) => Promise<void>;
  onIgnoreAll: () => Promise<void>;
  onGoToSettings: () => void;
}

interface DraftAcceptState {
  mode: 'new_task' | 'attach_material';
  courseName: string;
  isCreatingCourse: boolean;
  experimentLabel: string;
  deadlineIso: string;
  targetTaskId: string;
  errorText?: string;
}

export function SnifferInboxView({
  events,
  tasks,
  availableCourses,
  settings,
  onScanNow,
  onAccept,
  onIgnore,
  onIgnoreAll,
  onGoToSettings
}: SnifferInboxViewProps) {
  const [scanning, setScanning] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, DraftAcceptState>>({});

  const getItemCourseOptions = (
    item: SnifferEventItem,
    draftCourseName?: string,
    isCreating?: boolean
  ): string[] => {
    const merged = new Set(availableCourses.filter(Boolean));
    if (item.suggestedCourse.trim()) merged.add(item.suggestedCourse.trim());
    if (draftCourseName?.trim() && !isCreating) merged.add(draftCourseName.trim());
    return Array.from(merged).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  };

  const getDraft = (item: SnifferEventItem): DraftAcceptState => {
    const existing = drafts[item.id];
    if (existing) return existing;
    const baseOptions = getItemCourseOptions(item);
    return {
      mode: item.suggestedRole === 'material' && tasks.length > 0 ? 'attach_material' : 'new_task',
      courseName: item.suggestedCourse,
      isCreatingCourse: baseOptions.length === 0,
      experimentLabel: item.suggestedExperiment,
      deadlineIso: defaultDeadlineIso(7),
      targetTaskId: tasks[0]?.id ?? ''
    };
  };

  const patchDraft = (item: SnifferEventItem, patch: Partial<DraftAcceptState>) => {
    setDrafts((prev) => ({
      ...prev,
      [item.id]: {
        ...getDraft(item),
        ...patch
      }
    }));
  };

  const handleScan = async () => {
    setScanning(true);
    try {
      await onScanNow();
    } finally {
      setScanning(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">微信嗅探</h1>
        <div className="page-header-actions">
          <button
            type="button"
            className="m3-btn m3-btn-outlined"
            disabled={events.length === 0}
            onClick={() => void onIgnoreAll()}
          >
            <XCircle size={15} />
            忽略全部
          </button>
          <button
            type="button"
            className="m3-btn m3-btn-tonal"
            disabled={scanning || !settings.wechatConfirmed}
            onClick={handleScan}
          >
            <RefreshCw size={15} />
            {scanning ? '正在扫描…' : '立即扫描最近 14 天'}
          </button>
        </div>
      </div>

      {(!settings.wechatConfirmed || settings.wechatDirectories.length === 0) && (
        <div
          className="section-card"
          style={{
            background: '#fff8e6',
            borderColor: '#f5d78e',
            display: 'flex',
            flexDirection: 'column',
            gap: 12
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>尚未设置微信监听目录</div>
              <div style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 2 }}>
                为避免多账号混乱，请按下方教程手动添加你当前使用账号的文件目录
              </div>
            </div>
            <button type="button" className="m3-btn m3-btn-filled" onClick={onGoToSettings}>
              前往设置
            </button>
          </div>
          <WeChatPathGuide />
        </div>
      )}

      {events.length === 0 ? (
        <div className="empty-state">
          <Inbox size={38} className="empty-state-icon" />
          <h3 className="empty-state-title">暂无待处理文件</h3>
        </div>
      ) : (
        events.map((item) => {
          const draft = getDraft(item);
          const itemCourseOptions = getItemCourseOptions(
            item,
            draft.courseName,
            draft.isCreatingCourse
          );
          const selectCourseValue = itemCourseOptions.includes(draft.courseName)
            ? draft.courseName
            : '';
          return (
            <div key={item.id} className="section-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600, fontSize: 15 }}>{item.fileName}</span>
                    <span className="course-pill">{item.extension || '未知'}</span>
                    <span style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                      {formatFileSize(item.sizeBytes)} · 发现于 {formatDateTime(item.detectedAt)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                    {item.matchedReasons.map((reason) => (
                      <span
                        key={reason}
                        style={{
                          fontSize: 11,
                          padding: '2px 8px',
                          borderRadius: 99,
                          background: 'var(--md-sys-color-secondary-container)',
                          color: 'var(--md-sys-color-on-secondary-container)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4
                        }}
                      >
                        <Sparkles size={11} />
                        {reason}
                      </span>
                    ))}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--md-sys-color-on-surface-variant)',
                      marginTop: 6,
                      wordBreak: 'break-all'
                    }}
                  >
                    原路径：{item.sourcePath}
                  </div>
                </div>

                <button
                  type="button"
                  className="m3-btn m3-btn-text m3-btn-sm"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)', alignSelf: 'flex-start' }}
                  onClick={() => onIgnore(item.id)}
                >
                  <XCircle size={14} />
                  忽略
                </button>
              </div>

              <div
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: 'var(--md-sys-color-surface-container-low)'
                }}
              >
                <div style={{ display: 'flex', gap: 16, marginBottom: 10, fontSize: 13 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      checked={draft.mode === 'new_task'}
                      onChange={() => patchDraft(item, { mode: 'new_task' })}
                    />
                    新建为独立作业
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      checked={draft.mode === 'attach_material'}
                      disabled={tasks.length === 0}
                      onChange={() => patchDraft(item, { mode: 'attach_material' })}
                    />
                    作为配套资料添加到已有作业
                  </label>
                </div>

                {draft.mode === 'new_task' ? (
                  <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr 220px' }}>
                    {!draft.isCreatingCourse ? (
                      <select
                        className="m3-input"
                        aria-label="选择课程名称"
                        value={selectCourseValue}
                        onChange={(e) => {
                          const picked = e.target.value;
                          if (picked === CREATE_NEW_COURSE_VALUE) {
                            patchDraft(item, {
                              isCreatingCourse: true,
                              courseName: '',
                              errorText: undefined
                            });
                          } else {
                            patchDraft(item, {
                              courseName: picked,
                              errorText: undefined
                            });
                          }
                        }}
                      >
                        {selectCourseValue === '' && (
                          <option value="" disabled>
                            选择课程名称…
                          </option>
                        )}
                        {itemCourseOptions.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                        <option value={CREATE_NEW_COURSE_VALUE}>+ 创建新课程名称…</option>
                      </select>
                    ) : (
                      <div style={{ display: 'flex', gap: 6, minWidth: 0 }}>
                        <input
                          className="m3-input"
                          style={{ flex: 1, minWidth: 0 }}
                          placeholder="输入新课程名称…"
                          value={draft.courseName}
                          onChange={(e) =>
                            patchDraft(item, {
                              courseName: e.target.value,
                              errorText: undefined
                            })
                          }
                        />
                        {itemCourseOptions.length > 0 && (
                          <button
                            type="button"
                            className="m3-btn m3-btn-outlined m3-btn-sm"
                            style={{ height: 40, flexShrink: 0 }}
                            onClick={() =>
                              patchDraft(item, {
                                isCreatingCourse: false,
                                courseName: item.suggestedCourse || itemCourseOptions[0] || '',
                                errorText: undefined
                              })
                            }
                          >
                            选择已有
                          </button>
                        )}
                      </div>
                    )}
                    <input
                      className="m3-input"
                      placeholder="实验名称"
                      value={draft.experimentLabel}
                      onChange={(e) =>
                        patchDraft(item, {
                          experimentLabel: e.target.value,
                          errorText: undefined
                        })
                      }
                    />
                    <DeadlinePicker
                      compact
                      value={draft.deadlineIso}
                      onChange={(nextIso) => patchDraft(item, { deadlineIso: nextIso })}
                    />
                  </div>
                ) : (
                  <select
                    className="m3-input"
                    style={{ width: '100%' }}
                    value={draft.targetTaskId}
                    onChange={(e) => patchDraft(item, { targetTaskId: e.target.value })}
                  >
                    {tasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.semester} · {t.courseName} — {t.experimentLabel}
                      </option>
                    ))}
                  </select>
                )}

                {draft.errorText && (
                  <div
                    style={{
                      color: 'var(--md-sys-color-error)',
                      fontSize: 12,
                      marginTop: 8
                    }}
                  >
                    {draft.errorText}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                  <button
                    type="button"
                    className="m3-btn m3-btn-filled m3-btn-sm"
                    onClick={() => {
                      if (draft.mode === 'new_task' && !draft.courseName.trim()) {
                        patchDraft(item, { errorText: '请选择或输入课程名称' });
                        return;
                      }
                      void onAccept({
                        eventId: item.id,
                        mode: draft.mode,
                        semester: settings.currentSemester,
                        courseName: draft.courseName.trim(),
                        experimentLabel: draft.experimentLabel.trim(),
                        deadline: draft.deadlineIso,
                        targetTaskId: draft.targetTaskId
                      });
                    }}
                  >
                    <Check size={14} />
                    确认收录（复制留档）
                  </button>
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
