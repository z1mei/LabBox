import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  FolderTree,
  Inbox,
  Search,
  Settings,
  UploadCloud
} from 'lucide-react';
import type {
  AcceptSnifferInput,
  AppSettings,
  ImportTaskInput,
  PlatformInfo,
  SnifferEventItem,
  TaskStatus,
  TaskWithFiles
} from '@shared/index';
import { CoursesDirectoryView } from '../features/courses/CoursesDirectoryView';
import { ImportModal } from '../features/importer/ImportModal';
import { OnboardingModal } from '../features/onboarding/OnboardingModal';
import { SettingsView } from '../features/settings/SettingsView';
import { SnifferInboxView } from '../features/sniffer/SnifferInboxView';
import { TaskDetailSheet } from '../features/tasks/TaskDetailSheet';
import { TasksTimelineView } from '../features/tasks/TasksTimelineView';

type ActiveTab = 'tasks' | 'courses' | 'sniffer' | 'settings';

export function App() {
  const [platformInfo, setPlatformInfo] = useState<PlatformInfo | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [tasks, setTasks] = useState<TaskWithFiles[]>([]);
  const [snifferEvents, setSnifferEvents] = useState<SnifferEventItem[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('tasks');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [semesterFilter, setSemesterFilter] = useState<string>('');

  const [importOpen, setImportOpen] = useState(false);
  const [droppedPaths, setDroppedPaths] = useState<string[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [snackbarText, setSnackbarText] = useState<string | null>(null);

  const showToast = useCallback((text: string) => {
    setSnackbarText(text);
  }, []);

  useEffect(() => {
    if (!snackbarText) return;
    const timer = setTimeout(() => setSnackbarText(null), 3500);
    return () => clearTimeout(timer);
  }, [snackbarText]);

  const reloadAll = useCallback(async () => {
    const [pInfo, appSettings, taskList, pending] = await Promise.all([
      window.labbox.getPlatformInfo(),
      window.labbox.getSettings(),
      window.labbox.listTasks(),
      window.labbox.listPendingSnifferEvents()
    ]);
    setPlatformInfo(pInfo);
    setSettings(appSettings);
    setTasks(taskList);
    setSnifferEvents(pending);
    setSemesterFilter((prev) => prev || appSettings.currentSemester);
  }, []);

  useEffect(() => {
    void reloadAll();

    const unsubSniffer = window.labbox.onSnifferDetected((event) => {
      setSnifferEvents((prev) =>
        prev.some((e) => e.id === event.id) ? prev : [event, ...prev]
      );
      showToast(`微信嗅探发现疑似作业：${event.fileName}`);
    });

    const unsubNav = window.labbox.onNavigateTask((taskId) => {
      setActiveTab('tasks');
      setSelectedTaskId(taskId);
    });

    return () => {
      unsubSniffer();
      unsubNav();
    };
  }, [reloadAll, showToast]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) ?? null,
    [tasks, selectedTaskId]
  );

  const refreshTasksAndSettings = async () => {
    const [nextTasks, nextSettings] = await Promise.all([
      window.labbox.listTasks(),
      window.labbox.getSettings()
    ]);
    setTasks(nextTasks);
    setSettings(nextSettings);
  };

  const handleImportSubmit = async (input: ImportTaskInput) => {
    const created = await window.labbox.importTask(input);
    await refreshTasksAndSettings();
    setSelectedTaskId(created.id);
    setActiveTab('tasks');
    showToast(`已归档「${created.courseName} · ${created.experimentLabel}」`);
  };

  const handleOpenFile = async (taskId: string, fileId: string) => {
    try {
      const updated = await window.labbox.openManagedFile(taskId, fileId);
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      showToast(err instanceof Error ? err.message : '打开文件失败');
    }
  };

  const handleStartWork = async (taskId: string, templateFileId?: string) => {
    try {
      const res = await window.labbox.startOrContinueWork(taskId, templateFileId);
      setTasks((prev) => prev.map((t) => (t.id === res.task.id ? res.task : t)));
      showToast(
        res.createdNewFile
          ? `已在 work/ 生成作答副本：${res.openedFile.originalName}`
          : `已打开作答文件：${res.openedFile.originalName}`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '启动作答失败');
    }
  };

  const handleCopyMaterialToWork = async (taskId: string, materialFileId: string) => {
    try {
      const res = await window.labbox.copyMaterialToWork(taskId, materialFileId);
      setTasks((prev) => prev.map((t) => (t.id === res.task.id ? res.task : t)));
      showToast(`已复制资料至 work/ 并打开：${res.openedFile.originalName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleUpdateTask = async (
    patch: {
      id: string;
      courseName?: string;
      experimentLabel?: string;
      deadline?: string;
      status?: TaskStatus;
      notes?: string;
    },
    silent = false
  ) => {
    const updated = await window.labbox.updateTask(patch);
    await refreshTasksAndSettings();
    setSelectedTaskId(updated.id);
    if (!silent) {
      showToast('已更新作业信息');
    }
  };

  const handleAttachFiles = async (taskId: string, role: 'material' | 'work') => {
    const picked = await window.labbox.pickFiles(
      role === 'work' ? '选择做好的作业或草稿文件' : '选择补充配套实验资料'
    );
    if (picked.length === 0) return;
    const updated = await window.labbox.attachFiles({ taskId, filePaths: picked, role });
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    showToast(`已添加 ${picked.length} 个文件至 ${role === 'work' ? 'work/' : 'source/materials/'}`);
  };

  const handleRelinkFile = async (taskId: string, fileId: string) => {
    const picked = await window.labbox.pickFiles('重新选择本地文件以恢复关联');
    if (picked.length === 0) return;
    const updated = await window.labbox.relinkFile(taskId, fileId, picked[0]);
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    showToast('已恢复文件关联');
  };

  const handleDeleteTask = async (taskId: string, deleteFiles: boolean) => {
    await window.labbox.deleteTask(taskId, deleteFiles);
    setSelectedTaskId(null);
    await refreshTasksAndSettings();
    showToast('已删除该作业记录');
  };

  const handleScanNow = async () => {
    const found = await window.labbox.scanWeChatNow();
    const pending = await window.labbox.listPendingSnifferEvents();
    setSnifferEvents(pending);
    showToast(
      found.length > 0 ? `扫描完成，新发现 ${found.length} 个疑似作业文件` : '扫描完成，暂无新增匹配文件'
    );
  };

  const handleAcceptSniffer = async (input: AcceptSnifferInput) => {
    const createdOrUpdated = await window.labbox.acceptSnifferEvent(input);
    const [pending] = await Promise.all([
      window.labbox.listPendingSnifferEvents(),
      refreshTasksAndSettings()
    ]);
    setSnifferEvents(pending);
    setSelectedTaskId(createdOrUpdated.id);
    showToast('已收录到 LabBox 托管目录');
  };

  const handleIgnoreSniffer = async (eventId: string) => {
    await window.labbox.ignoreSnifferEvent(eventId);
    setSnifferEvents((prev) => prev.filter((e) => e.id !== eventId));
  };

  const handleIgnoreAllSniffer = async () => {
    await window.labbox.ignoreAllSnifferEvents();
    setSnifferEvents([]);
    showToast('已忽略全部待处理文件');
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const next = await window.labbox.updateSettings(patch);
    setSettings(next);
    if (patch.wechatConfirmed || patch.wechatDirectories) {
      const pending = await window.labbox.listPendingSnifferEvents();
      setSnifferEvents(pending);
    }
    showToast('设置已保存');
  };

  // Global window Drag & Drop handler
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    const paths = files.map((f) => window.labbox.getPathForFile(f)).filter(Boolean);
    if (paths.length > 0) {
      setDroppedPaths(paths);
      setImportOpen(true);
    }
  };

  const isDarwin = platformInfo?.os === 'darwin';

  if (!settings) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100vh' }}>
        正在加载 LabBox…
      </div>
    );
  }

  return (
    <div
      className="labbox-shell"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDraggingOver(false);
      }}
      onDrop={handleDrop}
    >
      {/* M3 Navigation Rail */}
      <nav className={`m3-rail ${isDarwin ? 'is-darwin' : ''}`} aria-label="主导航">
        <div className="rail-brand">
          <div className="rail-brand-mark">LB</div>
          <span className="rail-brand-text">LabBox</span>
        </div>

        <div className="rail-nav-list">
          <button
            type="button"
            className={`rail-nav-item ${activeTab === 'tasks' ? 'active' : ''}`}
            onClick={() => setActiveTab('tasks')}
          >
            <div className="rail-nav-pill">
              <CalendarClock size={20} />
            </div>
            <span className="rail-nav-label">时间轴</span>
          </button>

          <button
            type="button"
            className={`rail-nav-item ${activeTab === 'courses' ? 'active' : ''}`}
            onClick={() => setActiveTab('courses')}
          >
            <div className="rail-nav-pill">
              <FolderTree size={20} />
            </div>
            <span className="rail-nav-label">课程树</span>
          </button>

          <button
            type="button"
            className={`rail-nav-item ${activeTab === 'sniffer' ? 'active' : ''}`}
            onClick={() => setActiveTab('sniffer')}
          >
            <div className="rail-nav-pill">
              <Inbox size={20} />
              {snifferEvents.length > 0 && (
                <span className="rail-badge">{snifferEvents.length}</span>
              )}
            </div>
            <span className="rail-nav-label">微信嗅探</span>
          </button>
        </div>

        <button
          type="button"
          className={`rail-nav-item ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          <div className="rail-nav-pill">
            <Settings size={20} />
          </div>
          <span className="rail-nav-label">设置</span>
        </button>
      </nav>

      {/* Main Workspace */}
      <div className="labbox-workspace">
        <header className={`top-app-bar ${isDarwin ? 'is-darwin' : ''}`}>
          <div className="m3-search-bar">
            <Search size={18} color="#5f6368" />
            <input
              placeholder="搜索课程名、实验名称或托管文件名…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="top-actions">
            <select
              className="semester-select tabular-nums"
              aria-label="切换当前显示学期"
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value)}
            >
              <option value="ALL">全部学期</option>
              {settings.semesters.map((s) => (
                <option key={s} value={s}>
                  {s} 学期
                </option>
              ))}
            </select>

            <button
              type="button"
              className="m3-btn m3-btn-tonal"
              onClick={() => {
                setDroppedPaths([]);
                setImportOpen(true);
              }}
            >
              <UploadCloud size={16} />
              导入作业
            </button>
          </div>
        </header>

        <div className="workspace-body">
          <main className="main-scroll-pane">
            {activeTab === 'tasks' && (
              <TasksTimelineView
                tasks={tasks}
                searchQuery={searchQuery}
                currentSemester={semesterFilter}
                selectedTaskId={selectedTaskId}
                onSelectTask={setSelectedTaskId}
                onOpenFile={handleOpenFile}
                onStartWork={handleStartWork}
                onToggleComplete={(taskId, next) => void handleUpdateTask({ id: taskId, status: next })}
                onRevealFolder={(taskId) => void window.labbox.revealInExplorer(taskId)}
              />
            )}

            {activeTab === 'courses' && (
              <CoursesDirectoryView
                tasks={tasks}
                currentSemester={semesterFilter}
                onSelectTask={(id) => {
                  setSelectedTaskId(id);
                }}
                onStartWork={handleStartWork}
                onRevealFolder={(taskId) => void window.labbox.revealInExplorer(taskId)}
              />
            )}

            {activeTab === 'sniffer' && (
              <SnifferInboxView
                events={snifferEvents}
                tasks={tasks}
                settings={settings}
                onScanNow={handleScanNow}
                onAccept={handleAcceptSniffer}
                onIgnore={handleIgnoreSniffer}
                onIgnoreAll={handleIgnoreAllSniffer}
                onGoToSettings={() => setActiveTab('settings')}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={settings}
                platformInfo={platformInfo}
                onUpdateSettings={handleUpdateSettings}
              />
            )}
          </main>

          {selectedTask && activeTab !== 'settings' && (
            <TaskDetailSheet
              task={selectedTask}
              onClose={() => setSelectedTaskId(null)}
              onUpdateTask={handleUpdateTask}
              onOpenFile={handleOpenFile}
              onStartWork={handleStartWork}
              onCopyMaterialToWork={handleCopyMaterialToWork}
              onAttachFiles={handleAttachFiles}
              onReveal={(taskId, fileId) => window.labbox.revealInExplorer(taskId, fileId)}
              onRelinkFile={handleRelinkFile}
              onDeleteTask={handleDeleteTask}
            />
          )}
        </div>
      </div>

      {/* Global Drag & Drop Scrim */}
      {isDraggingOver && (
        <div className="drop-overlay">
          <div style={{ textAlign: 'center', color: 'var(--md-sys-color-on-primary-container)' }}>
            <UploadCloud size={48} />
            <h2 style={{ margin: '10px 0 4px' }}>松开即可导入</h2>
            <p style={{ margin: 0, fontSize: 14 }}>
              支持文档、压缩包与实验资料
            </p>
          </div>
        </div>
      )}

      {/* Onboarding Modal */}
      {!settings.onboardingCompleted && (
        <OnboardingModal
          settings={settings}
          onComplete={handleUpdateSettings}
        />
      )}

      {/* Import Modal */}
      <ImportModal
        open={importOpen}
        initialFilePaths={droppedPaths}
        settings={settings}
        onClose={() => setImportOpen(false)}
        onSubmit={handleImportSubmit}
      />

      {/* M3 Snackbar */}
      {snackbarText && (
        <div className="m3-snackbar" role="status">
          <span>{snackbarText}</span>
        </div>
      )}
    </div>
  );
}
