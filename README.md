# LabBox

> 面向大学生的开源跨平台本地作业管家与一键打开器（Windows 优先，架构原生兼容 macOS）

LabBox 帮你把微信群和桌面里散乱的实验报告、`.zip` 实验包、`.pptx` 课件与 `.asm` / `.c` 等实验资料统一纳管，按「学期 / 课程 / 实验」自动建档，**源文件与作答文件严格双保存**，以 Deadline 时间轴排序并一键唤起本地软件继续作答。

开源仓库地址：[https://github.com/z1mei/LabBox](https://github.com/z1mei/LabBox)

---

## 核心特性（V1.0）

- **双轨文件托管 & 自动建档**：按 `<学期>/<课程>/<实验>` 自动创建目录，`source/` 只读留存源报告与配套资料，`work/` 保存作答副本与终稿，桌面彻底清爽。
- **原件直接作答 & 学号姓名自动命名**：点击「开始做作业」直接复制导入的作业文件到 `work/` 并用本机默认程序打开（不额外生成空文档）；可选配置学号与姓名，作答文件自动重命名为 `学号+姓名+实验几`。
- **`.zip` 导入自动解压与多资料收录**：保留原始压缩包并自动安全解压（兼容 Windows GBK/CP936 与 UTF-8 中文文件名，防 Zip Slip），索引内部 `.docx` / `.pdf` / `.pptx` / `.asm` / `.c` 等全部实验资料。
- **微信目录定位引导 + 纯规则嗅探**：支持新版微信 4.0（`xwechat_files\...\msg\file`）与旧版（`WeChat Files\...\FileStorage\File`），自动探测或由用户粘贴/选择定位；按文件名关键词与课程名纯规则匹配（无 AI），支持多文件并发捕获与「忽略全部」。
- **时间轴与过期归档联动**：首页时间轴直接按 Deadline 从近到远排序，过期及已完成作业自动沉淀至「课程树」查看；内置 Google 风格 `DeadlinePicker`（默认中午 12:00）与临期桌面通知。
- **跨平台模块化底座**：基于 `IPlatformAdapter` 隔离 Windows (`win32`) 与 macOS (`darwin`) 系统差异，数据库采用 POSIX 相对路径。

---

## 技术栈

- **桌面运行时**：Electron 35 + Vite (`electron-vite`)
- **语言与前端**：TypeScript + React 19 + Google Material Design 3 CSS Tokens
- **本地存储与文件处理**：`sql.js` (WASM SQLite)、`adm-zip` + `iconv-lite`、`chokidar`
- **质量保障**：Vitest + ESLint + Prettier + GitHub Actions (`windows-latest` & `macos-latest`)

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
  - 可在微信「左下角 ≡ 设置 → 文件管理」查看保存路径，在 LabBox 中选择 `xwechat_files`（或具体账号目录下的 `msg\file` / `FileStorage\File`）；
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
│   │   ├── storage/        # 双轨建档、GBK/UTF8 Zip 自动解压、学号姓名作答副本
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

# 5. 打包桌面安装程序（输出至 release/）
npm run package:win   # 在 Windows 生成 NSIS 安装包 (.exe)
npm run package:mac   # 在 macOS 生成 Universal 安装包 (.dmg / .zip)
```

---

## 参与贡献

欢迎通过 Issue 与 Pull Request 参与开发！多人协作模块分工、分支约定与 IPC 新增流程请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 开源协议

本项目基于 [GNU GPL v3.0](LICENSE) 开源。
