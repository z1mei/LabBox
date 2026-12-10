<p align="center">
  <img src="build/icon.png" alt="LabBox Logo" width="120" height="120" />
</p>

<h1 align="center">LabBox</h1>

<p align="center">
  面向大学生的开源跨平台本地作业管家与一键打开器（Windows 优先，架构原生兼容 macOS）
</p>

LabBox 帮你把微信群和桌面里散乱的实验报告、`.zip` 实验包、`.pptx` 课件与 `.asm` / `.c` 等实验资料统一纳管，按「学期 / 课程 / 实验」自动建档，直接原地编辑导入文件，以 Deadline 时间轴排序并一键唤起本地软件继续作答。

开源仓库地址：[https://github.com/z1mei/LabBox](https://github.com/z1mei/LabBox)

---

## 核心特性（v1.1）

- **三种快捷导入方式（选文件 / 拖拽 / 复制粘贴）**：支持点击选择、拖入窗口，或在电脑资源管理器 / 微信 / 访达中复制单个或多个文件后直接按 `Ctrl+V` / `Cmd+V`（以及弹窗内点击「粘贴文件」）一键导入。
- **自动建档与原地直接编辑**：按 `<学期>/<课程>/<实验>` 自动创建目录并安全解压 `.zip`（兼容 Windows GBK/CP936 与 UTF-8 中文文件名，防 Zip Slip），不再冗余留存双份源文件，直接在导入文件中写作业；可选配置学号与姓名，主作业文档自动命名为 `学号+姓名+实验几`。
- **卡片独立编辑弹窗与文件角色管理**：取消挤占主区的右侧详情分栏，支持课程选择或新建、Deadline（默认中午 12:00）与备注即时自动保存；支持单个文件删除，以及切换「主作业文档 / 材料」用途。
- **微信多账号路径教程引导 + 纯规则嗅探**：取消多账号下易混淆的自动探测路径，内置定位教程引导用户添加当前登录账号目录（粘贴带 `YYYY-MM` 月份路径会自动回退到上级 `msg/file` 或 `FileStorage/File`）；按文件名关键词与课程名纯规则匹配（无 AI），支持多文件并发捕获与「忽略全部」。
- **精简时间轴与课程树归档联动**：首页时间轴全宽展示卡片并仅保留未过期进行中作业（按 Deadline 升序排列）；已逾期与已完成作业自动沉淀至「课程树」，可在课程树编辑弹窗内勾选「已完成」并从课程标题旁一键打开整个课程文件夹。
- **跨平台模块化底座与专属桌面图标**：基于 `IPlatformAdapter` 隔离 Windows (`win32`) 与 macOS (`darwin`) 系统差异，配套完整的 Windows `.ico`（多分辨率）与 macOS `.png` 应用图标及托盘集成。

---

## 技术栈

- **桌面运行时**：Electron 35 + Vite (`electron-vite`)
- **语言与前端**：TypeScript + React 19 + Google Material Design 3 CSS Tokens
- **本地存储与文件处理**：`sql.js` (WASM SQLite)、`adm-zip` + `iconv-lite`、`chokidar`
- **质量保障**：Vitest + ESLint + Prettier + GitHub Actions (`windows-latest`)

---

## 部署条件与环境要求

### 1. 开发与编译部署条件

| 条件项 | 最低要求 | 说明 |
| :--- | :--- | :--- |
| **操作系统** | Windows 10/11 (x64) 或 macOS 12+ (`arm64` / `x64`) | 构建 Windows 安装包需在 Windows 运行；构建 macOS `.dmg` 需在 macOS 真机或 GitHub Actions `macos-latest` 运行 |
| **Node.js** | `>= 20.0.0`（推荐 22 LTS / 已在 `v24.16.0` 验证） | 前端与 Electron 主进程均基于 TypeScript / ESM 构建 |
| **npm** | `>= 10.0.0`（已在 `11.13.0` 验证） | 安装依赖建议使用 `npm install` 或 `npm ci` |
| **Git** | `>= 2.30` | 用于拉取代码与多人协作分支管理 |
| **原生编译链** | **无需安装** | 核心依赖（`sql.js` / `adm-zip` / `chokidar`）全部为纯 JS 或 WASM，**不需要** Visual Studio C++ Build Tools、Python 或 Rust |
| **网络下载（首次安装）** | 可访问 npm 与 Electron 二进制源 | 首次 `npm install` 需拉取约 120MB 的 Electron 二进制；国内网络建议先设镜像：`set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` |

> **Node v24 兼容说明**：工程内置了 `scripts/ensure-electron.mjs` `postinstall` 钩子，可在 Electron 官方解压器在 Node 24 偶发不完整时自动补全二进制文件，防止出现 `Error: Electron uninstall`。

### 2. 终端用户运行条件

- **完全离线可用**：无需部署后端服务器、无需数据库服务、无需登录账号，所有作业元数据本地持久化在应用数据目录（Windows：`%APPDATA%\labbox\labbox.db`；macOS：`~/Library/Application Support/labbox/labbox.db`）。
- **外部软件依赖**：一键打开作业调用操作系统默认关联程序，本机需已安装对应的阅读或编辑软件（如 Microsoft Word / WPS / 浏览器或 PDF 阅读器 / 代码编辑器）。
- **微信嗅探前提**：
  - 需本机已安装并登录电脑端微信（或手动指定一个本地文件夹用于测试/导入）；
  - 多账号电脑可按应用内教程操作：在当前登录微信中右键任意已下载文件 →「在文件夹中显示」复制路径粘贴，或进入「设置 → 文件管理 → 打开文件夹」定位到该账号的 `msg/file`（旧版 `FileStorage/File`）；
  - macOS 下如遇微信容器目录权限受限，需通过系统目录选择器手动授权一次。

---

## 模块化目录结构

```text
src/
├── shared/                 # 跨进程公共契约与纯规则引擎（无 OS 依赖）
│   ├── types/              # 领域模型（Task / FileRecord / SnifferItem / Settings）
│   ├── ipc/                # 强类型 IPC 通道常量与 API 契约
│   └── rules/              # 名字优先嗅探规则、文件名正则解析、跨平台路径清洗
├── main/                   # Electron 主进程
│   ├── platform/           # OS 适配层（win32 / darwin）
│   ├── modules/
│   │   ├── database/       # sql.js 持久化与 Schema
│   │   ├── storage/        # 自动建档、GBK/UTF8 Zip 自动解压、直接编辑管理
│   │   ├── sniffer/        # 微信目录按月分目录监听与防抖规则引擎
│   │   ├── launcher/       # 默认软件唤起、托盘、Deadline 通知调度
│   │   └── extensions/     # V2.0 扩展预留桩（V1 不含 AI 功能）
│   └── ipc/                # 分模块 IPC 路由注册
├── preload/                # contextBridge 安全桥接与拖拽路径解析
└── renderer/               # Google Material Design 3 React 工作台
    ├── design-system/      # M3 Tokens 与通用组件（含 DeadlinePicker）
    └── features/           # onboarding / tasks / courses / sniffer / importer / settings
```

---

## 快速启动与打包部署

```bash
# 1. 克隆仓库并安装依赖
git clone https://github.com/z1mei/LabBox.git
cd LabBox
npm install

# 2. 启动桌面端开发模式（主进程/预加载支持 --watch 自动重启）
npm run dev

# 3. 运行类型检查、代码规范检查与单元测试
npm run typecheck
npm run lint
npm run test

# 4. 编译生产包产物（输出至 out/）
npm run build

# 5. 打包生成可安装应用（输出至 release/ 目录）
# Windows（生成 release/LabBox-1.1.0-win-x64-setup.exe 安装包，需在 Windows 本机运行）：
npm run package:win

# macOS（生成 release/LabBox-1.1.0-mac-universal.dmg 与 .zip，需在 macOS 或 macOS CI 运行）：
npm run package:mac
```

> **国内打包镜像加速**：首次执行 `package:win` 或 `package:mac` 时，`electron-builder` 会下载签名/NSIS 工具链与对应平台 Electron 包。如网络较慢，可在打包前设置镜像环境变量：
> - Windows PowerShell：`$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"; $env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"; npm run package:win`
> - macOS / Linux：`ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ npm run package:mac`
>
> **跨平台限制说明**：macOS 应用签名与 `.dmg` 镜像打包依赖 macOS 系统工具（如 `hdiutil`），无法直接在 Windows 下生成 `.dmg`，需在 Mac 电脑或 GitHub Actions `macos-latest` Runner 上执行 `npm run package:mac`。

---

## 参与贡献

欢迎通过 Issue 与 Pull Request 参与开发！多人协作模块分工、分支约定与 IPC 新增流程请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 开源协议

本项目基于 [GNU GPL v3.0](LICENSE) 开源。
