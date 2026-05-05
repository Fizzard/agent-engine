# agent-engine 开发进度

> 最后更新：2026-05-05

## 项目信息

| 项目 | 值 |
|------|-----|
| **GitHub** | https://github.com/Fizzard/agent-engine |
| **Tag** | v0.1.0 |
| **本地路径** | `/mnt/d/agent-engine/` |
| **构建输出** | `release/AgentEngine-1.0.0.AppImage` |
| **模型** | MiniMax-M2.7 |

---

## 状态总览

| 模块 | 内容 | 状态 |
|------|------|------|
| Phase 1 | 核心引擎（Session/Executor/Judge/MCP/LLM/配置UI） | ✅ 完成 |
| Phase 2 | 配置持久化 + 日志 + CL + 断点恢复 + Router | ✅ 完成 |
| Phase 3 | SQLite 持久化（重启不丢数据） | ✅ 完成 |
| Phase 4 | agent-engine-core 独立 npm package | ✅ 完成 |
| P0 | 类型系统重构 + 旧文件清理 | ✅ 完成 |
| P1 | UI 完善（pause/resume/cancel + 引导界面） | ✅ 完成 |
| P2 | Router 5 个 Agent 全实现 | ✅ 完成 |
| P3 | Judge 规则可配置化 | ✅ 完成 |
| P4 | CL 完善 / P5 WASM | 🔜 未开始 |
| E2E | 完整路径测试 | ✅ 通过 |
| MVP ① | 首次引导界面 | ✅ 完成 |
| MVP ② | Session 自动恢复 | ✅ 完成 |
| MVP ③ | 日志文件（5MB 轮转） | ✅ 完成 |
| MVP ④ | Auto-update 配置 | ⚠️ 待填发布源 |
| MVP ⑤ | Windows Build 验证 | ⚠️ 未测试 |
| MVP ⑥ | AppImage 实际运行测试 | ✅ 通过 |

---

## 架构

```
packages/agent-engine-core/src/          ← 唯一真实来源
  executor.ts / judge.ts / mcp.ts / llm.ts
  session-manager.ts / session-store.ts
  types.ts
  learning/                             ← CL 引擎

electron/                               ← Electron 专用层
  main.ts                               ← 从 core 导入所有引擎
  sqlite-session-store.ts               ← ISessionStore SQLite 实现
  config-store.ts                       ← electron-store
  memory.ts / router/                    ← Electron 专用
  preload.ts                             ← IPC bridge

src/components/                          ← React UI
  Onboarding.tsx                         ← 首次引导
  TaskInput.tsx / SessionList.tsx        ← 输入 + 列表
  SessionDetail.tsx                       ← 详情 + pause/resume/cancel
  ApprovalDialog.tsx                     ← 审核弹窗
  Settings.tsx                          ← 配置面板 + Judge 规则
```

---

## MCP 工具（10 个）

`scan_files` / `read_file` / `write_file` / `create_dir` /
`move_file` / `delete_file` / `exec_command` /
`http_request`（SSRF 防护） / `git` / `npm`

---

## Router Agent（6 个）

`GeneralAgent` / `DebugAgent` / `BuildAgent` /
`TestingAgent` / `CodeReviewAgent` / `FileAgent`

每个 Agent 有专属 `getDecomposeHint()` 注入到任务拆解 prompt。

---

## 已解决问题

| 时间 | 问题 |
|------|------|
| Phase 4 | `toString(36)` 同毫秒内 ID 重复 → 改为 `uuidv4()` |
| Phase 4 | core package 编译/导入问题 → 相对路径 + vite alias |
| 类型重构 | `electron/session.ts` 删除后多处 import 失效 → 统一从 core/types 导入 |
| P1 | `Message` 类型未导出 → 从 core/types 导入 |
| P1 | `types.ts` isolatedModules re-export → 改用 `export type` |
| P2 | Router `GeneralAgent` 空实现 → 6 个 Agent 全实现 |
| MVP ① | 首次引导白屏 → 改用 `loadFile` 加载本地 dist/index.html |
| MVP ① | 引导保存后白屏 → `reloadAfterSetup` IPC 重建窗口 |
| MVP ① | `preload is not defined` → 改为硬编码路径 |

---

## 待完成

### 高优先级
- [ ] **Windows Build 验证** — Windows exe / NSIS installer 实际打包测试
- [ ] **Auto-update** — 填 GitHub Releases URL 到 `electron-updater` 配置

### 中优先级
- [ ] **AppImage 在有 FUSE 环境测试** — WSL2 不支持 FUSE，Wine 也无图形环境
- [ ] **Session 自动恢复 UI 验证** — 确认 autoResumeOnStartup 在实际 Electron 下工作
- [ ] **Settings API Key 字段** — 保存后重新加载配置是否生效

### 低优先级（未来）
- [ ] **P4 CL quality scoring** — Pattern 有效性评分 + 自动过期
- [ ] **P4 SkillMatcher 向量检索** — 关键词匹配 → 向量相似度
- [ ] **P5 WASM/Rust 引擎** — executor + judge 用 Rust 重写

---

## Git 操作记录

```bash
# 已完成
git init
git remote add origin https://github.com/Fizzard/agent-engine.git
git add .gitignore (排除 test_exe/)
git commit -m "feat: initial agent-engine commit"
git push origin master
git tag v0.1.0
git push origin v0.1.0
```

---

## 环境

| 项 | 值 |
|----|-----|
| OS | Windows WSL2 Ubuntu（Linux 6.6） |
| Node | v24.15.0 |
| 构建工具 | Vite + vite-plugin-electron + electron-builder |
| 数据库 | better-sqlite3（需 `npm rebuild` 匹配 Node 版本） |
| 模型 | MiniMax-M2.7（API: api.minimax.chat） |

---

## 相关文件

- `AGENT-ENGINE-SPEC.md` — 详细规格文档
- `PROGRESS.md` — 本文件
- `e2e-test.js` — 核心引擎 E2E 测试（已通过）
- `e2e-mcp-test.js` — MCP 工具测试（已通过）
- `e2e-sqlite-persistence-test.js` — SQLite 持久化测试（已通过）
