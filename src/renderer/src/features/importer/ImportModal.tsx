import { useCallback, useEffect, useState } from 'react';
import { ClipboardPaste, FileArchive, FilePlus2, X } from 'lucide-react';
import { parseHomeworkMetadataFromName, type AppSettings, type ImportTaskInput } from '@shared/index';
import { DeadlinePicker } from '../../design-system/DeadlinePicker';
import { defaultDeadlineIso } from '../../utils/formatters';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

interface ImportModalProps {
  open: boolean;
  initialFilePaths: string[];
  settings: AppSettings;
  onClose: () => void;
  onSubmit: (input: ImportTaskInput) => Promise<void>;
}

export function ImportModal({
  open,
  initialFilePaths,
  settings,
  onClose,
  onSubmit
}: ImportModalProps) {
  const [filePaths, setFilePaths] = useState<string[]>(initialFilePaths);
  const [semester, setSemester] = useState(settings.currentSemester);
  const [courseName, setCourseName] = useState('');
  const [experimentLabel, setExperimentLabel] = useState('');
  const [courseTouched, setCourseTouched] = useState(false);
  const [expTouched, setExpTouched] = useState(false);
  const [deadlineIso, setDeadlineIso] = useState(defaultDeadlineIso(7));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');

  const pickPrimaryName = (paths: string[]): string => {
    const primary =
      paths.find((p) => /\.(docx|doc|pdf|zip)$/i.test(p)) ?? paths[0] ?? '';
    return primary.split(/[\\/]/).pop() || '';
  };

  useEffect(() => {
    if (!open) return;
    setFilePaths(initialFilePaths);
    setSemester(settings.currentSemester);
    setDeadlineIso(defaultDeadlineIso(7));
    setNotes('');
    setErrorText('');
    setCourseTouched(false);
    setExpTouched(false);

    if (initialFilePaths.length > 0) {
      const firstName = pickPrimaryName(initialFilePaths);
      const parsed = parseHomeworkMetadataFromName(firstName, settings.courses);
      setCourseName(parsed.suggestedCourse);
      setExperimentLabel(parsed.suggestedExperiment);
    } else {
      setCourseName('');
      setExperimentLabel('');
    }
  }, [open, initialFilePaths, settings.courses, settings.currentSemester]);

  const appendFilePaths = useCallback(
    (incoming: string[]) => {
      if (incoming.length === 0) return;
      const merged = Array.from(new Set([...filePaths, ...incoming]));
      setFilePaths(merged);
      setErrorText('');

      const primaryName = pickPrimaryName(merged);
      if (primaryName) {
        const parsed = parseHomeworkMetadataFromName(primaryName, settings.courses);
        if (!courseTouched && parsed.suggestedCourse) {
          setCourseName(parsed.suggestedCourse);
        }
        if (!expTouched && parsed.suggestedExperiment) {
          setExperimentLabel(parsed.suggestedExperiment);
        }
      }
    },
    [filePaths, settings.courses, courseTouched, expTouched]
  );

  useEffect(() => {
    if (!open) return;
    const handlePaste = async (e: ClipboardEvent) => {
      const eventPaths = Array.from(e.clipboardData?.files ?? [])
        .map((f) => window.labbox.getPathForFile(f))
        .filter(Boolean);
      if (isEditableTarget(e.target) && eventPaths.length === 0) return;

      const clipboardPaths = await window.labbox.readClipboardFiles();
      const resolved = clipboardPaths.length >= eventPaths.length ? clipboardPaths : eventPaths;
      if (resolved.length > 0) {
        e.preventDefault();
        appendFilePaths(resolved);
      }
    };
    const listener = (e: ClipboardEvent) => {
      void handlePaste(e);
    };
    window.addEventListener('paste', listener);
    return () => window.removeEventListener('paste', listener);
  }, [open, appendFilePaths]);

  if (!open) return null;

  const hasZip = filePaths.some((p) => p.toLowerCase().endsWith('.zip'));

  const handlePickMoreFiles = async () => {
    const picked = await window.labbox.pickFiles('选择源实验报告、压缩包或实验资料');
    appendFilePaths(picked);
  };

  const handlePasteFiles = async () => {
    setErrorText('');
    const pasted = await window.labbox.readClipboardFiles();
    if (pasted.length === 0) {
      setErrorText('剪贴板中未检测到本地文件，请先复制文件后再粘贴');
      return;
    }
    appendFilePaths(pasted);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (filePaths.length === 0) {
      setErrorText('请至少选择一个作业文件或压缩包');
      return;
    }
    if (!courseName.trim() || !experimentLabel.trim()) {
      setErrorText('请填写课程名称与实验名称/序号');
      return;
    }
    setSubmitting(true);
    setErrorText('');
    try {
      await onSubmit({
        filePaths,
        semester: semester.trim() || settings.currentSemester,
        courseName: courseName.trim(),
        experimentLabel: experimentLabel.trim(),
        deadline: deadlineIso,
        notes
      });
      onClose();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '导入失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="m3-dialog" role="dialog" aria-modal="true" aria-label="导入实验报告与资料">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 19 }}>导入作业与实验资料</h2>
          <button type="button" className="m3-btn m3-btn-text" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleFormSubmit}>
          <div className="section-card" style={{ padding: 14, marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>
                已选文件（{filePaths.length}）
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="m3-btn m3-btn-outlined m3-btn-sm" onClick={handlePasteFiles}>
                  <ClipboardPaste size={14} />
                  粘贴文件
                </button>
                <button type="button" className="m3-btn m3-btn-tonal m3-btn-sm" onClick={handlePickMoreFiles}>
                  <FilePlus2 size={14} />
                  选择文件
                </button>
              </div>
            </div>

            {filePaths.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                请选择、拖入或直接复制粘贴实验报告、压缩包或课程资料
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {filePaths.map((p) => (
                  <div
                    key={p}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 10px',
                      borderRadius: 8,
                      background: 'var(--md-sys-color-surface-container-low)',
                      fontSize: 12
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.split(/[\\/]/).pop()}
                    </span>
                    <button
                      type="button"
                      className="m3-btn m3-btn-text m3-btn-sm"
                      onClick={() => setFilePaths((prev) => prev.filter((item) => item !== p))}
                    >
                      移除
                    </button>
                  </div>
                ))}
              </div>
            )}

            {hasZip && (
              <div
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: '#eef4ff',
                  color: 'var(--md-sys-color-on-primary-container)',
                  fontSize: 12,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6
                }}
              >
                <FileArchive size={15} />
                检测到压缩包，导入时将自动解压内部资料
              </div>
            )}
          </div>

          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="imp-semester">学期</label>
              <input
                id="imp-semester"
                className="m3-input"
                list="semester-suggestions"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                required
              />
              <datalist id="semester-suggestions">
                {settings.semesters.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div className="form-field">
              <label htmlFor="imp-course">课程名称</label>
              <input
                id="imp-course"
                className="m3-input"
                list="course-suggestions"
                placeholder="例如：操作系统 / 微机原理"
                value={courseName}
                onChange={(e) => {
                  setCourseTouched(true);
                  setCourseName(e.target.value);
                }}
                required
              />
              <datalist id="course-suggestions">
                {settings.courses.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div className="form-field">
              <label htmlFor="imp-exp">实验序号 / 名称</label>
              <input
                id="imp-exp"
                className="m3-input"
                placeholder="例如：实验三 进程调度"
                value={experimentLabel}
                onChange={(e) => {
                  setExpTouched(true);
                  setExperimentLabel(e.target.value);
                }}
                required
              />
            </div>

            <div className="form-field">
              <label>Deadline（默认中午 12:00）</label>
              <DeadlinePicker value={deadlineIso} onChange={setDeadlineIso} />
            </div>

            <div className="form-field full">
              <label htmlFor="imp-notes">备注（可选）</label>
              <textarea
                id="imp-notes"
                className="m3-textarea"
                placeholder="记录提交方式（如学习通/邮箱命名格式）或注意事项…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          {errorText && (
            <div style={{ color: 'var(--md-sys-color-error)', fontSize: 13, marginTop: 10 }}>
              {errorText}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
            <button type="button" className="m3-btn m3-btn-outlined" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="m3-btn m3-btn-filled" disabled={submitting}>
              {submitting ? '正在归档解压…' : '创建文件夹并导入'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
