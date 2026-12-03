# 贡献指南 (CONTRIBUTING)

感谢你参与 **LabBox** 开源项目开发！为便于多人高效并行开发、减少 Git 合并冲突，请遵循以下模块化协作规范。

---

## 1. 模块分工边界

| 模块域 | 目录路径 | 职责说明 |
| :--- | :--- | :--- |
| **契约与纯规则层** | `src/shared/`、`src/preload/` | 领域实体、IPC 通道签名、跨平台路径清洗、嗅探纯规则。**修改契约需先在 PR 中同步说明** |
| **平台适配层** | `src/main/platform/win32/`、`darwin/` | 微信目录探测、系统托盘/菜单栏、窗口属性，禁止业务模块直接写 `process.platform` 分支 |
| **存储与数据库** | `src/main/modules/database/`、`storage/` | SQLite Schema、`source/` 与 `work/` 双保存、Zip 解压与安全校验（数据库一律存 POSIX 相对路径） |
| **嗅探与系统集成** | `src/main/modules/sniffer/`、`launcher/` | 文件系统监听防抖、规则匹配、`shell.openPath` 与 Deadline 通知调度 |
| **Google M3 设计系统** | `src/renderer/design-system/` | M3 Tokens、Navigation Rail、Card、Side Sheet、Dialog、Snackbar |
| **前端功能切片** | `src/renderer/features/*` | `tasks`、`courses`、`sniffer`、`importer`、`settings` 按特性拆目录独立迭代 |

---

## 2. Git 分支与提交规范

1. **分支命名**：
   - 新功能：`feat/<模块名>-<简短描述>`（例如 `feat/sniffer-macos-paths`）
   - 修复缺陷：`fix/<模块名>-<简短描述>`（例如 `fix/storage-zip-gbk`）
   - 文档或规范：`docs/<简短描述>`
2. **提交信息（Conventional Commits）**：
   - `feat(storage): support GBK zip filename decoding`
   - `fix(sniffer): debounce incomplete file writes`
   - `ui(tasks): align twin-track card to M3 elevation tokens`
3. **隐私红线**：
   - **禁止提交个人真实课程作业、测试 `.db` 文件或包含个人 `wxid` 的路径配置**。本地验证请使用项目忽略目录（如 `.labbox-test/`）。

---

## 3. 提交 PR 前本地检查清单

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

确保以上 4 项命令均通过后再发起 Pull Request，GitHub Actions 会自动在 `windows-latest` 与 `macos-latest` 上复验。
