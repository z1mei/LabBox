import { useEffect, useState } from 'react';
import {
  Bell,
  Download,
  ExternalLink,
  FolderOpen,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck
} from 'lucide-react';
import {
  GITHUB_RELEASES_PAGE_URL,
  GITHUB_REPO_URL,
  type AppSettings,
  type PlatformInfo,
  type UpdateCheckResult,
  type UpdateDownloadProgress,
  type UpdateReleaseAsset,
  type WeChatPathCandidate
} from '@shared/index';
import { formatDateTime, formatFileSize } from '../../utils/formatters';
import { WeChatPathGuide } from '../sniffer/WeChatPathGuide';

interface SettingsViewProps {
  settings: AppSettings;
  platformInfo: PlatformInfo | null;
  updateResult: UpdateCheckResult | null;
  checkingUpdate: boolean;
  downloadProgress: UpdateDownloadProgress | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onCheckUpdates: () => Promise<void>;
  onDownloadUpdate: (asset: UpdateReleaseAsset) => Promise<void>;
  onCancelUpdateDownload: () => Promise<void>;
  onOpenDownloadedUpdate: (savedPath: string, revealOnly?: boolean) => Promise<void>;
  onOpenUpdateUrl: (url?: string) => Promise<void>;
}

export function SettingsView({
  settings,
  platformInfo,
  updateResult,
  checkingUpdate,
  downloadProgress,
  onUpdateSettings,
  onCheckUpdates,
  onDownloadUpdate,
  onCancelUpdateDownload,
  onOpenDownloadedUpdate,
  onOpenUpdateUrl
}: SettingsViewProps) {
  const [studentId, setStudentId] = useState(settings.studentId);
  const [studentName, setStudentName] = useState(settings.studentName);
  const [manualPathInput, setManualPathInput] = useState('');
  const [detectedCandidates, setDetectedCandidates] = useState<WeChatPathCandidate[]>([]);
  const [detectMsg, setDetectMsg] = useState('');
  const [detectError, setDetectError] = useState('');
  const [newPositiveKw, setNewPositiveKw] = useState('');
  const [newNegativeKw, setNewNegativeKw] = useState('');
  const [newCourse, setNewCourse] = useState('');

  useEffect(() => {
    setStudentId(settings.studentId);
    setStudentName(settings.studentName);
  }, [settings.studentId, settings.studentName]);

  const previewWorkFile =
    studentId.trim() || studentName.trim()
      ? `${studentId.trim()}${studentName.trim()}实验三.docx`
      : '课程名_实验三.docx';

  const handlePickWorkspace = async () => {
    const picked = await window.labbox.pickDirectory('选择作业托管根目录');
    if (picked) {
      await onUpdateSettings({ workspaceRoot: picked });
    }
  };

  const addWeChatDirectoryUnique = async (targetPath: string) => {
    const exists = settings.wechatDirectories.some(
      (d) => d.toLowerCase() === targetPath.toLowerCase()
    );
    const nextDirs = exists ? settings.wechatDirectories : [...settings.wechatDirectories, targetPath];
    await onUpdateSettings({
      wechatDirectories: nextDirs,
      wechatConfirmed: true,
      snifferEnabled: true
    });
  };

  const resolveAndApplyWeChatPath = async (rawPath: string) => {
    setDetectError('');
    setDetectMsg('');
    try {
      const resolved = await window.labbox.resolveWeChatPath(rawPath);
      if (resolved.length === 0) {
        setDetectError('请输入有效的文件夹路径');
        return;
      }
      if (resolved.length === 1 && !resolved[0].exists) {
        setDetectError(`文件夹不存在：${resolved[0].path}`);
        return;
      }
      if (resolved.length === 1 && !resolved[0].requiresPermissionGrant) {
        const target = resolved[0].path;
        await addWeChatDirectoryUnique(target);
        setDetectedCandidates(resolved);
        setDetectMsg(`已添加监听目录：${target}`);
        setManualPathInput('');
      } else {
        setDetectedCandidates(resolved);
        setDetectMsg(
          `检测到该路径下存在 ${resolved.length} 个微信账号文件夹，请对照上方教程核对后，仅点击确认你当前使用的账号：`
        );
      }
    } catch (err) {
      setDetectError(err instanceof Error ? err.message : '添加微信目录失败，请重试');
    }
  };

  const handleAddManualWeChatDir = async () => {
    setDetectError('');
    try {
      const picked = await window.labbox.pickDirectory(
        '选择微信账号的 msg/file 或 FileStorage/File 目录'
      );
      if (!picked) return;
      await resolveAndApplyWeChatPath(picked);
    } catch (err) {
      setDetectError(err instanceof Error ? err.message : '打开目录选择器失败');
    }
  };

  const handleConfirmCandidate = async (candidatePath: string) => {
    setDetectError('');
    try {
      await addWeChatDirectoryUnique(candidatePath);
      setDetectMsg(`已启用监听目录：${candidatePath}`);
    } catch (err) {
      setDetectError(err instanceof Error ? err.message : '保存目录失败');
    }
  };

  const handleRemoveDir = async (dir: string) => {
    const next = settings.wechatDirectories.filter((d) => d !== dir);
    await onUpdateSettings({
      wechatDirectories: next,
      wechatConfirmed: next.length > 0 ? settings.wechatConfirmed : false
    });
  };

  const addKeyword = async (type: 'pos' | 'neg') => {
    const raw = (type === 'pos' ? newPositiveKw : newNegativeKw).trim();
    if (!raw) return;
    if (type === 'pos') {
      if (!settings.snifferPositiveKeywords.includes(raw)) {
        await onUpdateSettings({
          snifferPositiveKeywords: [...settings.snifferPositiveKeywords, raw]
        });
      }
      setNewPositiveKw('');
    } else {
      if (!settings.snifferNegativeKeywords.includes(raw)) {
        await onUpdateSettings({
          snifferNegativeKeywords: [...settings.snifferNegativeKeywords, raw]
        });
      }
      setNewNegativeKw('');
    }
  };

  const addCourse = async () => {
    const c = newCourse.trim();
    if (!c) return;
    if (!settings.courses.includes(c)) {
      await onUpdateSettings({ courses: [...settings.courses, c] });
    }
    setNewCourse('');
  };

  return (
    <div style={{ maxWidth: 880 }}>
      <div className="page-header">
        <h1 className="page-title">设置</h1>
      </div>

      {/* Student Profile (Optional auto work naming) */}
      <div className="section-card">
        <h3 style={{ margin: '0 0 6px', fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
          <UserCheck size={16} />
          学号与姓名（可选）
        </h3>
        <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
          作答文件命名：{previewWorkFile}
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            className="m3-input tabular-nums"
            style={{ flex: 1, minWidth: 160 }}
            placeholder="学号（可选，如 20240101）"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
          />
          <input
            className="m3-input"
            style={{ flex: 1, minWidth: 140 }}
            placeholder="姓名（可选，如 张三）"
            value={studentName}
            onChange={(e) => setStudentName(e.target.value)}
          />
          <button
            type="button"
            className="m3-btn m3-btn-tonal"
            onClick={() =>
              onUpdateSettings({
                studentId: studentId.trim(),
                studentName: studentName.trim()
              })
            }
          >
            保存学号姓名
          </button>
        </div>
      </div>

      {/* Workspace Root & Semester */}
      <div className="section-card">
        <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>作业托管根目录与学期设置</h3>
        <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
          <input className="m3-input" style={{ flex: 1 }} readOnly value={settings.workspaceRoot} />
          <button type="button" className="m3-btn m3-btn-outlined" onClick={handlePickWorkspace}>
            更改根目录
          </button>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={settings.autoSemester}
            onChange={(e) => onUpdateSettings({ autoSemester: e.target.checked })}
          />
          根据系统时间自动选择当前学期（当前自动识别：{settings.currentSemester}）
        </label>
      </div>

      {/* WeChat Directory Detection & Confirmation */}
      <div className="section-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15 }}>微信文件嗅探目录</h3>
            <div style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 2 }}>
              状态：{settings.wechatConfirmed && settings.snifferEnabled ? '监听中' : '未启用'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="m3-btn m3-btn-tonal m3-btn-sm" onClick={handleAddManualWeChatDir}>
              <Plus size={14} />
              选择文件夹
            </button>
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <WeChatPathGuide />
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input
            className="m3-input"
            style={{ flex: 1 }}
            placeholder="示例：xwechat_files/wxid_xxx/msg/file"
            value={manualPathInput}
            onChange={(e) => setManualPathInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void resolveAndApplyWeChatPath(manualPathInput);
              }
            }}
          />
          <button
            type="button"
            className="m3-btn m3-btn-filled"
            onClick={() => void resolveAndApplyWeChatPath(manualPathInput)}
          >
            添加路径
          </button>
        </div>

        {detectError && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 8,
              background: 'var(--md-sys-color-error-container)',
              color: 'var(--md-sys-color-on-error-container)',
              fontSize: 12,
              marginBottom: 10
            }}
          >
            {detectError}
          </div>
        )}

        {detectMsg && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 8,
              background: '#eef4ff',
              fontSize: 12,
              marginBottom: 10
            }}
          >
            {detectMsg}
          </div>
        )}

        {detectedCandidates.length > 0 && (
          <div style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {detectedCandidates.map((c) => {
              const alreadyAdded = settings.wechatDirectories.some(
                (d) => d.toLowerCase() === c.path.toLowerCase()
              );
              return (
                <div
                  key={c.path}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: 'var(--md-sys-color-surface-container-low)'
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 12 }}>{c.label}</div>
                    <div style={{ fontSize: 12, wordBreak: 'break-all' }}>{c.path}</div>
                  </div>
                  <button
                    type="button"
                    className="m3-btn m3-btn-filled m3-btn-sm"
                    disabled={alreadyAdded}
                    onClick={() => handleConfirmCandidate(c.path)}
                  >
                    {alreadyAdded ? '已确认使用' : '确认此路径'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {settings.wechatDirectories.map((dir) => (
            <div
              key={dir}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid var(--md-sys-color-outline-variant)'
              }}
            >
              <span style={{ fontSize: 13, wordBreak: 'break-all' }}>{dir}</span>
              <button
                type="button"
                className="m3-btn m3-btn-text m3-btn-sm"
                style={{ color: 'var(--md-sys-color-error)' }}
                onClick={() => handleRemoveDir(dir)}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Course & Sniffer Rules */}
      <div className="section-card">
        <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>课程与嗅探关键词</h3>

        <div style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>课程名</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {settings.courses.map((course) => (
              <span key={course} className="m3-chip">
                {course}
                <button
                  type="button"
                  style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}
                  onClick={() =>
                    onUpdateSettings({ courses: settings.courses.filter((c) => c !== course) })
                  }
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="m3-input"
              placeholder="添加课程名（如：微机原理）"
              value={newCourse}
              onChange={(e) => setNewCourse(e.target.value)}
            />
            <button type="button" className="m3-btn m3-btn-outlined" onClick={addCourse}>
              添加课程
            </button>
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>正向关键词</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {settings.snifferPositiveKeywords.map((kw) => (
              <span key={kw} className="m3-chip">
                {kw}
                <button
                  type="button"
                  style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}
                  onClick={() =>
                    onUpdateSettings({
                      snifferPositiveKeywords: settings.snifferPositiveKeywords.filter((k) => k !== kw)
                    })
                  }
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="m3-input"
              placeholder="添加正向词"
              value={newPositiveKw}
              onChange={(e) => setNewPositiveKw(e.target.value)}
            />
            <button type="button" className="m3-btn m3-btn-outlined" onClick={() => addKeyword('pos')}>
              添加
            </button>
          </div>
        </div>

        <div>
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>排除关键词（黑名单降噪）</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {settings.snifferNegativeKeywords.map((kw) => (
              <span key={kw} className="m3-chip">
                {kw}
                <button
                  type="button"
                  style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}
                  onClick={() =>
                    onUpdateSettings({
                      snifferNegativeKeywords: settings.snifferNegativeKeywords.filter((k) => k !== kw)
                    })
                  }
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="m3-input"
              placeholder="添加排除词"
              value={newNegativeKw}
              onChange={(e) => setNewNegativeKw(e.target.value)}
            />
            <button type="button" className="m3-btn m3-btn-outlined" onClick={() => addKeyword('neg')}>
              添加
            </button>
          </div>
        </div>
      </div>

      {/* Built-in GitHub Releases Update Channel */}
      <div className="section-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 10
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Download size={16} />
              软件更新（GitHub 通道）
            </h3>
            <div
              style={{
                fontSize: 12,
                color: 'var(--md-sys-color-on-surface-variant)',
                marginTop: 2,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                flexWrap: 'wrap'
              }}
            >
              <span>当前版本：v{platformInfo?.appVersion ?? '—'}</span>
              <span>·</span>
              <span>更新源：</span>
              <button
                type="button"
                className="m3-btn m3-btn-text m3-btn-sm"
                style={{ height: 'auto', padding: 0, fontSize: 12 }}
                onClick={() => void onOpenUpdateUrl(GITHUB_REPO_URL)}
              >
                {GITHUB_REPO_URL}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="m3-btn m3-btn-outlined m3-btn-sm"
              onClick={() => void onOpenUpdateUrl(GITHUB_RELEASES_PAGE_URL)}
            >
              <ExternalLink size={14} />
              前往 Releases
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-filled m3-btn-sm"
              disabled={checkingUpdate}
              onClick={() => void onCheckUpdates()}
            >
              <RefreshCw size={14} />
              {checkingUpdate ? '检查中…' : '检查更新'}
            </button>
          </div>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={settings.autoCheckUpdates}
            onChange={(e) => void onUpdateSettings({ autoCheckUpdates: e.target.checked })}
          />
          启动时自动检查 GitHub 更新
        </label>

        {updateResult?.status === 'up_to_date' && (
          <div
            style={{
              marginTop: 12,
              padding: '10px 12px',
              borderRadius: 10,
              background: '#ecfdf3',
              color: '#146c2e',
              fontSize: 12
            }}
          >
            当前已是最新版本（v{updateResult.currentVersion}）· 上次检查：
            {formatDateTime(updateResult.checkedAt)}
          </div>
        )}

        {updateResult?.status === 'error' && (
          <div
            style={{
              marginTop: 12,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'var(--md-sys-color-error-container)',
              color: 'var(--md-sys-color-on-error-container)',
              fontSize: 12,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap'
            }}
          >
            <span>{updateResult.errorMessage || '检查更新失败，请稍后重试'}</span>
            <button
              type="button"
              className="m3-btn m3-btn-outlined m3-btn-sm"
              onClick={() => void onOpenUpdateUrl(updateResult.releaseUrl)}
            >
              手动前往 GitHub 查看
            </button>
          </div>
        )}

        {updateResult?.status === 'update_available' && (
          <div
            style={{
              marginTop: 12,
              padding: 12,
              borderRadius: 12,
              background: '#eef4ff',
              border: '1px solid #c7dbff',
              display: 'flex',
              flexDirection: 'column',
              gap: 10
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="course-pill">发现新版本 v{updateResult.latestVersion}</span>
                {updateResult.publishedAt && (
                  <span style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                    发布于 {formatDateTime(updateResult.publishedAt)}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="m3-btn m3-btn-text m3-btn-sm"
                onClick={() => void onOpenUpdateUrl(updateResult.releaseUrl)}
              >
                <ExternalLink size={13} />
                前往 Release 页面下载
              </button>
            </div>

            {updateResult.releaseNotes && (
              <div
                style={{
                  maxHeight: 120,
                  overflowY: 'auto',
                  whiteSpace: 'pre-wrap',
                  fontSize: 12,
                  lineHeight: 1.55,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: '#ffffff',
                  border: '1px solid #dce8ff',
                  color: 'var(--md-sys-color-on-surface)'
                }}
              >
                {updateResult.releaseNotes}
              </div>
            )}

            {updateResult.matchedAsset ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                  匹配安装包：{updateResult.matchedAsset.name}
                  {updateResult.matchedAsset.sizeBytes > 0
                    ? `（${formatFileSize(updateResult.matchedAsset.sizeBytes)}）`
                    : ''}
                </div>

                {downloadProgress?.status === 'downloading' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div
                      style={{
                        height: 8,
                        borderRadius: 99,
                        background: '#d3e3fd',
                        overflow: 'hidden'
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${downloadProgress.percent}%`,
                          background: 'var(--md-sys-color-primary)',
                          transition: 'width 120ms linear'
                        }}
                      />
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 12
                      }}
                    >
                      <span className="tabular-nums">
                        正在下载：{downloadProgress.percent}%（
                        {formatFileSize(downloadProgress.receivedBytes)}
                        {downloadProgress.totalBytes > 0
                          ? ` / ${formatFileSize(downloadProgress.totalBytes)}`
                          : ''}
                        ）
                      </span>
                      <button
                        type="button"
                        className="m3-btn m3-btn-outlined m3-btn-sm"
                        onClick={() => void onCancelUpdateDownload()}
                      >
                        取消下载
                      </button>
                    </div>
                  </div>
                )}

                {downloadProgress?.status === 'completed' && downloadProgress.savedPath && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      flexWrap: 'wrap'
                    }}
                  >
                    <span style={{ fontSize: 12, color: '#146c2e', fontWeight: 600 }}>
                      下载完成：{downloadProgress.assetName}
                    </span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="m3-btn m3-btn-outlined m3-btn-sm"
                        onClick={() =>
                          void onOpenDownloadedUpdate(downloadProgress.savedPath!, true)
                        }
                      >
                        <FolderOpen size={14} />
                        打开所在文件夹
                      </button>
                      <button
                        type="button"
                        className="m3-btn m3-btn-filled m3-btn-sm"
                        onClick={() =>
                          void onOpenDownloadedUpdate(downloadProgress.savedPath!, false)
                        }
                      >
                        立即打开安装
                      </button>
                    </div>
                  </div>
                )}

                {downloadProgress?.status === 'error' && (
                  <div style={{ fontSize: 12, color: 'var(--md-sys-color-error)' }}>
                    {downloadProgress.errorMessage || '下载失败，请重试'}
                  </div>
                )}

                {downloadProgress?.status === 'cancelled' && (
                  <div style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                    已取消下载
                  </div>
                )}

                {downloadProgress?.status !== 'downloading' &&
                  downloadProgress?.status !== 'completed' && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="m3-btn m3-btn-filled m3-btn-sm"
                        onClick={() => void onDownloadUpdate(updateResult.matchedAsset!)}
                      >
                        <Download size={14} />
                        下载安装包
                      </button>
                    </div>
                  )}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                未匹配到当前系统架构的安装包，请点击上方「前往 Release 页面下载」手动获取。
              </div>
            )}
          </div>
        )}
      </div>

      {/* System & Tray Preferences */}
      <div className="section-card">
        <h3 style={{ margin: '0 0 10px', fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Bell size={16} />
          提醒与桌面集成
        </h3>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={settings.minimizeToTray}
            onChange={(e) => onUpdateSettings({ minimizeToTray: e.target.checked })}
          />
          关闭窗口时最小化至系统托盘（保持后台微信嗅探与 Deadline 提醒）
        </label>
        <div style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
          运行环境：{platformInfo ? `${platformInfo.os} (${platformInfo.arch}) · v${platformInfo.appVersion}` : '加载中…'} · 开源仓库：github.com/z1mei/LabBox
        </div>
      </div>
    </div>
  );
}
