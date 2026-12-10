import { useState } from 'react';
import { CheckCircle2, FolderOpen, FolderSearch, ShieldCheck, UserCheck } from 'lucide-react';
import type { AppSettings, WeChatPathCandidate } from '@shared/index';
import { LabBoxLogo } from '../../design-system/LabBoxLogo';
import { WeChatPathGuide } from '../sniffer/WeChatPathGuide';

interface OnboardingModalProps {
  settings: AppSettings;
  onComplete: (patch: Partial<AppSettings>) => Promise<void>;
}

export function OnboardingModal({ settings, onComplete }: OnboardingModalProps) {
  const [workspaceRoot, setWorkspaceRoot] = useState(settings.workspaceRoot);
  const [studentId, setStudentId] = useState(settings.studentId);
  const [studentName, setStudentName] = useState(settings.studentName);
  const [manualPathInput, setManualPathInput] = useState('');
  const [pathError, setPathError] = useState('');
  const [multiAccountHint, setMultiAccountHint] = useState('');
  const [candidates, setCandidates] = useState<WeChatPathCandidate[]>([]);
  const [selectedDirs, setSelectedDirs] = useState<string[]>(settings.wechatDirectories);
  const [saving, setSaving] = useState(false);

  const handlePickWorkspace = async () => {
    const picked = await window.labbox.pickDirectory('选择 LabBox 作业托管根目录');
    if (picked) setWorkspaceRoot(picked);
  };

  const applyResolvedPath = async (rawPath: string) => {
    setPathError('');
    setMultiAccountHint('');
    try {
      const resolved = await window.labbox.resolveWeChatPath(rawPath);
      if (resolved.length === 0) {
        setPathError('请输入有效的文件夹路径');
        return;
      }
      if (resolved.length === 1 && !resolved[0].exists) {
        setPathError(`文件夹不存在：${resolved[0].path}`);
        return;
      }
      const nextCandidates = [...candidates];
      const nextSelected = [...selectedDirs];

      for (const item of resolved) {
        if (!nextCandidates.some((c) => c.path.toLowerCase() === item.path.toLowerCase())) {
          nextCandidates.push(item);
        }
      }

      if (resolved.length === 1) {
        const only = resolved[0];
        if (
          only.exists &&
          !only.requiresPermissionGrant &&
          !nextSelected.some((d) => d.toLowerCase() === only.path.toLowerCase())
        ) {
          nextSelected.push(only.path);
        }
      } else {
        setMultiAccountHint(
          `检测到该目录下有 ${resolved.length} 个微信账号文件夹，请对照教程确认并仅勾选你当前使用的账号目录。`
        );
      }

      setCandidates(nextCandidates);
      setSelectedDirs(nextSelected);
      setManualPathInput('');
    } catch (err) {
      setPathError(err instanceof Error ? err.message : '添加目录失败');
    }
  };

  const handleAddManualWeChatDir = async () => {
    setPathError('');
    try {
      const picked = await window.labbox.pickDirectory(
        '选择微信账号的 msg/file 或 FileStorage/File 目录'
      );
      if (!picked) return;
      await applyResolvedPath(picked);
    } catch (err) {
      setPathError(err instanceof Error ? err.message : '选择目录失败');
    }
  };

  const toggleDir = (targetPath: string) => {
    setSelectedDirs((prev) =>
      prev.includes(targetPath) ? prev.filter((p) => p !== targetPath) : [...prev, targetPath]
    );
  };

  const handleConfirm = async (enableSniffer: boolean) => {
    setSaving(true);
    try {
      await onComplete({
        workspaceRoot,
        studentId: studentId.trim(),
        studentName: studentName.trim(),
        wechatDirectories: enableSniffer ? selectedDirs : [],
        wechatConfirmed: enableSniffer && selectedDirs.length > 0,
        snifferEnabled: enableSniffer && selectedDirs.length > 0,
        onboardingCompleted: true
      });
    } finally {
      setSaving(false);
    }
  };

  const previewWorkFile =
    studentId.trim() || studentName.trim()
      ? `${studentId.trim()}${studentName.trim()}实验三.docx`
      : '课程名_实验三.docx';

  return (
    <div className="modal-backdrop">
      <div className="m3-dialog" role="dialog" aria-modal="true" aria-label="欢迎使用 LabBox">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <LabBoxLogo size={44} />
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>欢迎使用 LabBox</h2>
          </div>
        </div>

        <div className="section-card" style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
            <FolderOpen size={16} />
            1. 作业保存根目录
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              className="m3-input"
              style={{ flex: 1 }}
              value={workspaceRoot}
              onChange={(e) => setWorkspaceRoot(e.target.value)}
            />
            <button type="button" className="m3-btn m3-btn-outlined" onClick={handlePickWorkspace}>
              更改目录
            </button>
          </div>
        </div>

        <div className="section-card">
          <div style={{ fontWeight: 600, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
            <UserCheck size={16} />
            2. 学号与姓名（可选）
          </div>
          <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
            作答文件命名：{previewWorkFile}
          </p>
          <div className="form-grid">
            <input
              className="m3-input tabular-nums"
              placeholder="学号（可选，如 20240101）"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
            />
            <input
              className="m3-input"
              placeholder="姓名（可选，如 张三）"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
            />
          </div>
        </div>

        <div className="section-card">
          <div style={{ fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
            <FolderSearch size={16} />
            3. 微信文件目录（可选）
          </div>
          <div style={{ marginBottom: 10 }}>
            <WeChatPathGuide compact />
          </div>

          {multiAccountHint && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: '#fff8e6',
                border: '1px solid #f5d78e',
                fontSize: 12,
                marginBottom: 10
              }}
            >
              {multiAccountHint}
            </div>
          )}

          {(candidates.length > 0 || selectedDirs.length > 0) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {candidates.map((cand) => {
                const checked = selectedDirs.includes(cand.path);
                return (
                  <label
                    key={cand.path}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: 10,
                      borderRadius: 10,
                      border: checked
                        ? '1px solid var(--md-sys-color-primary)'
                        : '1px solid var(--md-sys-color-outline-variant)',
                      background: checked ? '#f5f8ff' : 'var(--md-sys-color-surface)',
                      cursor: 'pointer'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleDir(cand.path)}
                      style={{ marginTop: 3 }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{cand.label}</div>
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--md-sys-color-on-surface-variant)',
                          wordBreak: 'break-all'
                        }}
                      >
                        {cand.path}
                      </div>
                      {cand.requiresPermissionGrant && (
                        <div style={{ fontSize: 11, color: 'var(--md-sys-color-warning)', marginTop: 2 }}>
                          macOS 沙盒受限，请点击下方「手动选择目录」授权该文件夹。
                        </div>
                      )}
                    </div>
                  </label>
                );
              })}

              {selectedDirs
                .filter((d) => !candidates.some((c) => c.path === d))
                .map((manual) => (
                  <label
                    key={manual}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: 10,
                      borderRadius: 10,
                      border: '1px solid var(--md-sys-color-primary)',
                      background: '#f5f8ff'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked
                      onChange={() => toggleDir(manual)}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>手动添加的监听目录</div>
                      <div style={{ fontSize: 12, wordBreak: 'break-all' }}>{manual}</div>
                    </div>
                  </label>
                ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <input
              className="m3-input"
              style={{ flex: 1, height: 34, fontSize: 12 }}
              placeholder="示例：xwechat_files/wxid_xxx/msg/file"
              value={manualPathInput}
              onChange={(e) => setManualPathInput(e.target.value)}
            />
            <button
              type="button"
              className="m3-btn m3-btn-tonal m3-btn-sm"
              onClick={() => void applyResolvedPath(manualPathInput)}
            >
              添加路径
            </button>
            <button type="button" className="m3-btn m3-btn-outlined m3-btn-sm" onClick={handleAddManualWeChatDir}>
              浏览文件夹
            </button>
          </div>
          {pathError && (
            <div style={{ color: 'var(--md-sys-color-error)', fontSize: 12, marginTop: 6 }}>
              {pathError}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 }}>
          <button
            type="button"
            className="m3-btn m3-btn-text"
            disabled={saving}
            onClick={() => handleConfirm(false)}
          >
            暂不开启微信监听
          </button>
          <button
            type="button"
            className="m3-btn m3-btn-filled"
            disabled={saving}
            onClick={() => handleConfirm(true)}
          >
            <ShieldCheck size={16} />
            {selectedDirs.length > 0 ? '确认目录并进入 LabBox' : '完成配置并进入 LabBox'}
            <CheckCircle2 size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
