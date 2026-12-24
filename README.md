<p align="center">
  <img src="build/icon.png" alt="LabBox Logo" width="120" height="120" />
</p>

<h1 align="center">LabBox</h1>

<p align="center">
  <strong>面向大学生的开源跨平台本地作业管家与一键打开器</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v1.2.0-0B57D0?style=flat-square" alt="Version v1.2.0" />
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-1B6EF3?style=flat-square" alt="Platform Windows and macOS" />
  <img src="https://img.shields.io/badge/Electron-35-47848F?style=flat-square" alt="Electron 35" />
  <img src="https://img.shields.io/badge/license-GPL--3.0-green?style=flat-square" alt="License GPL-3.0" />
</p>

<p align="center">
  <a href="https://github.com/z1mei/LabBox/releases/latest">下载最新版本</a>
  ·
  <a href="#核心特性">核心特性</a>
  ·
  <a href="#安装与使用说明">安装与使用</a>
  ·
  <a href="#本地开发与打包">开发与打包</a>
</p>

---

LabBox 帮你把微信群和桌面里散乱的实验报告（`.docx` / `.pdf`）、`.zip` 实验包、`.pptx` 课件与 `.c` / `.asm` / `.py` 等课程资料统一纳管。文件按「`学期 / 课程 / 实验`」自动建档并原地直接编辑，首页以 Deadline 紧迫度排序，一键唤起本机 Word / PDF / IDE 继续写作业，让桌面始终保持清爽。

---

## 核心特性

- **三种零阻力导入方式（选文件 / 拖拽 / 复制粘贴）**
  - 支持点击「导入作业」选择文件、直接拖入窗口，或在资源管理器 / 微信 / 访达中复制单个或多个本地文件后按 `Ctrl+V`（macOS 为 `Cmd+V`）直接粘贴导入（兼容 Windows `CF_HDROP` / `FileNameW`、macOS `NSFilenamesPboardType` 及纯文本路径）。
- **单目录自动建档与原地直接编辑**
  - 按 `<workspaceRoot>/<学期>/<课程>/<实验>/` 自动建档，导入 `.zip` 时自动安全解压（兼容 Windows GBK/CP936 与 UTF-8 中文文件名，内置 Zip Slip 路径校验），不再冗余保留双份源文件，点击「打开写作业」直接原地编辑保存。
  - 可选配置学号与姓名，导入时主作业文档自动命名为 `学号+姓名+实验几.ext`。
- **简洁时间轴与课程树归档联动**
  - 首页「作业时间轴」全宽展示未过期且进行中的作业，按 Deadline 由近到远自动排序，并支持系统托盘与临期桌面提醒。
  - 已逾期或已完成的作业自动沉淀到「课程树」按课程归类；每个课程标题旁提供「打开文件夹」一键直达整个课程目录，并在课程树编辑弹窗内支持将已逾期归档作业勾选标记为「已完成」。
- **卡片独立编辑弹窗与文件角色管理**
  - 点击卡片不再挤占右侧空间（右侧 Flex 槽位预留给后续 V2.0 AI 功能），每条作业提供独立的「编辑」按钮。
  - 弹窗内支持从已有课程下拉选择或新建课程、Google Material Design 3 风格 `DeadlinePicker`（默认中午 `12:00`）、备注即时自动保存（无手动保存按钮），以及单文件删除和「主作业文档 / 材料」切换。
- **微信多账号教程引导 + 纯规则嗅探（无 AI）**
  - 针对同台电脑登录过多个微信账号的场景，取消易混淆的自动探测路径，内置定位教程引导用户添加当前登录账号的 `msg/file`（或旧版 `FileStorage/File`）；粘贴含 `YYYY-MM` 月份的子目录会自动回退到上级目录。
  - 采用「重名称、宽格式」纯规则引擎匹配课程名与关键词，支持多文件并发捕获、「忽略全部」以及嗅探箱内直接下拉选择/新建课程。
- **内置 GitHub 更新通道**
  - 内置指向本仓库 Releases 的更新检查与下载通道：支持启动时自动检查（可在设置中开关）与设置页手动检查，按当前系统与 CPU 架构自动匹配 Windows `.exe` 或 macOS `.dmg`，支持应用内带进度条下载、随时取消以及下载后一键打开安装。

---

## 安装与使用说明

前往 [GitHub Releases](https://github.com/z1mei/LabBox/releases/latest) 下载对应系统的最新版本：

### Windows（x64）
- **安装版（推荐）**：`LabBox-<version>-win-x64-setup.exe` —— NSIS 安装向导，支持自定义安装路径与开始菜单快捷方式，并支持应用内更新自动匹配。
- **免安装解压版**：`LabBox-<version>-win-x64-portable.7z` —— 使用 Windows 11 自带解压或 7-Zip 解压后，直接双击 `LabBox.exe` 即可运行。

### macOS（Apple Silicon / M 系列芯片）
- **安装镜像**：`LabBox-<version>-mac-arm64.dmg` —— 打开镜像后将 `LabBox.app` 拖入「应用程序（Applications）」。
- **首次打开放行**：当前安装包尚未进行 Apple 开发者公证，如系统提示“已损坏”或“无法验证开发者”，请在终端执行一次以下命令后重新打开：
  ```bash
  xattr -cr /Applications/LabBox.app
  ```
- **微信目录读取权限**：macOS 会保护微信应用容器目录。如需使用微信文件嗅探，请在系统弹窗时点击「允许」，或在「系统设置 → 隐私与安全性」中为 LabBox 授予读取权限，并通过 LabBox 内的目录选择器手动授权一次微信文件目录。

### 本地数据与隐私
- **离线优先**：无需注册账号或部署后端服务，所有作业记录持久化保存在本地 SQLite 数据库：
  - Windows：`%APPDATA%\labbox\labbox.db`
  - macOS：`~/Library/Application Support/labbox/labbox.db`
- **网络访问范围**：应用仅在执行「检查更新 / 下载安装包」时访问 GitHub Releases API（`api.github.com/repos/z1mei/LabBox`）与官方附件下载 CDN，且严格校验证书与域名白名单。
- **外部软件依赖**：一键打开作业调用系统默认关联程序（如 Word / WPS / PDF 阅读器 / VS Code 等）。

---

## 技术栈与项目结构

- **桌面与构建**：Electron 35 + `electron-vite` + `electron-builder`
- **前端界面**：React 19 + TypeScript + Google Material Design 3 CSS Tokens + `lucide-react`
- **本地存储与文件能力**：`sql.js`（WASM SQLite）、`adm-zip` + `iconv-lite`、`chokidar`
- **质量与自动化**：Vitest + ESLint + Prettier + GitHub Actions（`windows-latest`）

```text
LabBox/
├── build/                          # 打包图标（icon.ico / icon.png）与 macOS entitlements
├── resources/                      # 运行时窗口与系统托盘图标
├── scripts/                        # Node 24 Electron 二进制自检补全脚本
├── src/
│   ├── shared/                     # 跨进程共享类型、IPC 通道契约与纯规则引擎
│   │   ├── types/                  # Task / ManagedFile / Sniffer / Update / Settings 类型
│   │   ├── ipc/                    # 强类型 IPC 通道常量与 preload API 定义
│   │   └── rules/                  # 嗅探规则、文件名解析、路径清洗、Deadline 与 Semver 工具
│   ├── main/                       # Electron 主进程
│   │   ├── platform/               # 跨平台适配层（win32 / darwin）
│   │   ├── modules/
│   │   │   ├── database/           # sql.js 本地持久化与 Schema 管理
│   │   │   ├── storage/            # 单目录建档、GBK/UTF-8 Zip 安全解压与单文件删除
│   │   │   ├── sniffer/            # 微信按月分目录监听与防抖规则引擎
│   │   │   ├── launcher/           # 默认软件唤起、托盘提醒与跨平台剪贴板文件读取
│   │   │   ├── updater/            # GitHub Releases 版本检测、流式下载与安装启动
│   │   │   └── extensions/         # V2.0 AI 能力扩展预留接口
│   │   └── ipc/                    # IPC 路由注册
│   ├── preload/                    # contextBridge 安全桥接与拖拽文件真实路径解析
│   └── renderer/                   # React + Material Design 3 前端工作台
│       └── src/
│           ├── design-system/      # M3 Tokens、LabBoxLogo 与 DeadlinePicker
│           └── features/           # onboarding / tasks / courses / sniffer / importer / settings
└── tests/                          # Vitest 单元测试（规则、存储、嗅探、剪贴板、更新）
```

---

## 本地开发与打包

### 环境要求

| 条件项 | 要求 | 说明 |
| :--- | :--- | :--- |
| **操作系统** | Windows 10/11 (x64) 或 macOS 12+ | Windows `.exe` 需在 Windows 构建；macOS `.dmg` 需在 macOS 构建 |
| **Node.js** | `>= 20.0.0`（推荐 22 LTS，已验证 `v24.16.0`） | 内置 `scripts/ensure-electron.mjs` `postinstall` 钩子兼容 Node 24 |
| **npm** | `>= 10.0.0` | 建议使用 `npm install` 或 `npm ci` |
| **原生编译链** | **无需安装** | 核心依赖均为纯 JS 或 WASM，无需 VS C++ Build Tools / Python / Rust |

### 常用命令

```bash
# 1. 克隆仓库并安装依赖
git clone https://github.com/z1mei/LabBox.git
cd LabBox
npm install

# 2. 启动开发模式（主进程 / 预加载自动热重启）
npm run dev

# 3. 运行类型检查、代码规范检查与单元测试
npm run typecheck
npm run lint
npm run test

# 4. 编译生产产物（输出至 out/）
npm run build

# 5. 打包安装包（输出至 release/）
npm run package:win   # Windows: 复用本地 Electron 生成 NSIS .exe 安装包
npm run package:mac   # macOS: 生成 .dmg 与 .zip
```

> **国内网络打包加速**：首次安装或打包需要下载 Electron / NSIS / 签名工具，可先设置镜像环境变量：
> - **Windows PowerShell**：
>   ```powershell
>   $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
>   $env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
>   npm run package:win
>   ```
> - **macOS / Linux**：
>   ```bash
>   ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ npm run package:mac
>   ```

---

## 参与贡献

欢迎通过 Issue 与 Pull Request 参与共建！模块分工、分支规范与新增 IPC 流程请参考 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 开源协议

本项目基于 [GNU GPL v3.0](LICENSE) 协议开源。
