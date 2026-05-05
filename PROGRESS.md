# agent-engine 开发进度

## 项目路径
`/mnt/d/agent-engine/`

## 状态总览

| Phase | 内容 | 状态 |
|-------|------|------|
| Phase 1 | 核心引擎（Session/Executor/Judge/MCP/LLM/配置UI） | ✅ 完成 |
| Phase 2.1 | 配置持久化（electron-store + IPC） | ✅ 完成 |
| Phase 2.2 | 日志与错误处理 | ✅ 完成 |
| Phase 2.3 | Continuous Learning（Pattern 抽取/匹配/注入） | ✅ 完成 |
| Phase 2.4 | 断点恢复（cancel/pause/resume） | ✅ 完成 |
| Phase 2.5 | 多Agent Router | ✅ 完成（框架） |
| Phase 3 | 持久化 Session 存储（SQLite） | ✅ 完成 |
| Phase 4 | 核心引擎抽取（独立 npm package） + electron 接入 + 旧文件清理 | ✅ 完成 |

---

## 已完成模块

### 核心引擎（packages/agent-engine-core/src/）
- `executor.ts` — 任务拆解 + 步骤执行 + Judge 判断
- `judge.ts` — 两层判断（规则 + LLM），规则外置 `config/judge-rules.json`
- `mcp.ts` — 10 个 MCP 工具（scan/read/write/move/copy/delete/exec + http_request + git + npm）
- `llm.ts` — MiniMax API + 30s 超时 + 3 次重试 + prompt 构建函数
- `session-manager.ts` — SessionManager（ISessionStore 接口）
- `learning/` — CL 引擎（Pattern 抽取/匹配/注入）

### Electron 层（electron/）
- `main.ts` — 从 agent-engine-core 导入 Executor/Judge/LearningEngine/SessionManager
- `sqlite-session-store.ts` — ISessionStore SQLite 实现（Electron 专用）
- `config-store.ts` — electron-store 配置管理（Electron 专用）
- `memory.ts` — Judge 记忆（Electron 专用）
- `router/` — 多 Agent 路由（Electron 专用）
- `preload.ts` — IPC bridge（pause/resume/cancel 已暴露）


### UI 层（src/components/）
- `SessionDetail` — 已有暂停/继续/取消按钮 + 操作按钮
- `SessionList` — 列表 + 点击选中
- `ApprovalDialog` — 批准/拒绝审核弹窗
- `Settings` — 配置 UI（LLM/审核/存储/通用）
- `TaskInput` — 任务输入
- `electron/config-store.ts` — electron-store 配置管理

### 配置 UI
- `src/components/Settings.tsx` — LLM/Judge/通用配置面板 + Session 存储后端选择
- `src/App.tsx` — 主界面 + Settings 切换
- `src/index.css` — 样式

### Continuous Learning
- `electron/learning/skill-storage.ts` — Pattern JSON 持久化（`~/.openclaw/agent-engine-patterns/`）
- `electron/learning/session-reviewer.ts` — Session → 结构化记录（extractSessionRecord）
- `electron/learning/pattern-extractor.ts` — LLM 模式抽取（extractPattern）
- `electron/learning/skill-matcher.ts` — 历史模式匹配 + Hint 生成
- `electron/learning/learning-engine.ts` — CL 引擎本体（整合 storage/extractor/matcher）

**Hint 注入链路：**
```
任务开始 → LearningEngine.getHintsForTask()
         → SkillMatcher.match() 查历史 Pattern
         → SkillMatcher.buildHints() 生成提示文本
         → Executor.decomposeTask(task, hints)
         → buildHintPrompt() 注入 system prompt
         → LLM 返回计划步骤
```

**Pattern 抽取链路：**
```
任务结束（status=completed）
  → Executor.onTaskComplete(sessionId)
  → LearningEngine.onTaskComplete(session)
  → extractPattern(session) 调用 LLM
  → SkillStorage.savePattern()
```

### 断点恢复
- `executor.cancelSession(sessionId)` — 标记 failed
- `executor.pauseSession(sessionId)` — 标记 paused（仅状态）
- `executor.resumeSession(sessionId)` — 恢复 running + 续跑
- IPC: `agent:pause` / `agent:resume` / `agent:cancel`

### 多Agent Router
- `electron/router/agent-interface.ts` — ExpertAgent 接口定义
- `electron/router/task-router.ts` — TaskRouter
  - 规则 + LLM 双模式任务类型分析（debug/build/testing/install/file-management/code-review/general）
  - 内置 GeneralAgent（基于现有 Executor）
  - Agent 注册机制（可扩展自定义 Agent）

---

## E2E 测试验证（2026-05-03）

**模型修复：** `MiniMax-Text-01` → `MiniMax-M2.7`（API 支持的模型）

**E2E 测试结果（e2e-test.js）：**
```
任务: 在 /tmp 目录下创建 hello-agent.txt，写入 "hello from agent-engine"，然后读取内容

[1] 任务拆解（MiniMax-M2.7）
    LLM 返回: [{"name":"创建并写入文件","action":"write_file",...}, {"name":"读取文件内容","action":"read_file",...}]

[2] 执行步骤
    write_file → OK → Judge: continue
    read_file → OK → Judge: continue

[3] 验证
    文件内容: "hello from agent-engine" ✅
```

---

## build 输出

```
release/AgentEngine-1.0.0.AppImage  — 231MB（SIGKILL snap 打包阶段终止，不影响 AppImage）
release/linux-unpacked/             — electron-builder --dir 输出
dist-electron/main.js              — 367KB
dist-electron/preload.js           — 1KB
dist/index.html + assets/          — React UI
```

---

## 已修复的 Bug

1. **模型名错误** — `MiniMax-Text-01` 不在 API 支持列表中，改为 `MiniMax-M2.7`
2. **skill-storage.ts** — 移除未使用的 `readdir` import

---

## Phase 3 已完成（SQLite 持久化）

Session 存储抽象为 `ISessionStore` 接口，JSON 和 SQLite 两套实现可切换。

### 新增文件
- `electron/session-store.ts` — ISessionStore 接口定义
- `electron/sqlite-session-store.ts` — SQLite 实现（WAL 模式，ON DELETE CASCADE）

### 重构文件
- `electron/session.ts` — SessionManager 实现 ISessionStore（原有的 JSON 文件实现）
- `electron/executor.ts` — 依赖从 `SessionManager` 改为 `ISessionStore`
- `electron/router/task-router.ts` — 同上
- `electron/main.ts` — 根据 `config.sessionStorage` 选择后端
- `electron/config-store.ts` — 新增 `sessionStorage: 'json' | 'sqlite'` 配置项

### 存储策略
- **JSON 模式**：500ms 防抖写入，对象全量保存
- **SQLite 模式**：WAL 模式，steps 执行前写记录（防崩溃），current_step_id 精确断点
- **迁移**：首次启动时检测旧 JSON 文件，自动迁移到 SQLite

### 配置项
```ts
// 在 Settings UI 中可选
sessionStorage: 'json' | 'sqlite'  // 默认 json
```


---

## Phase 4 已完成（核心引擎抽取为独立 npm package + electron 接入 + 旧文件清理）

**Phase 4 中修复的 Bug：**
- SqliteSessionStore ID 冲突 — `toString(36)` 同毫秒内生成重复 ID，改为 `uuidv4().slice(0,8)`

将 Executor / Judge / MCP / LLM / LearningEngine 从 Electron 解耦，抽取为独立 package。

### 目录结构
```
packages/agent-engine-core/
  src/
    index.ts              — 导出入口
    types.ts              — 全局类型定义（Session/Step/ToolResult/JudgeResult/...）
    session-store.ts      — ISessionStore 接口
    session-manager.ts    — SessionManager 实现（JSON 文件，内存 Map）
    executor.ts          — Executor 引擎
    judge.ts             — Judge 两层判断
    mcp.ts              — MCP 工具注册表（10 个工具）
    llm.ts              — LLM API 封装
    learning/
      learning-engine.ts  — CL 引擎本体
      skill-storage.ts   — Pattern 存储
      pattern-extractor.ts — LLM 模式抽取
      skill-matcher.ts   — 历史模式匹配
      session-reviewer.ts — Session 结构化提取
```

### 验证结果
- 所有 10 个 MCP 工具正常注册 ✅
- SessionManager 增删改查正常 ✅
- Judge / Executor 实例化正常 ✅
- 事件系统正常 ✅
- pause/resume/cancel 生命周期正常 ✅
- **可在无 Electron 环境下独立运行** ✅

### 后续接入方式
Electron main.ts 改为：
```ts
import { Executor, Judge, SessionManager } from 'agent-engine-core'
// 不再直接用 electron/ 下的 executor.ts
```
Phase 4 WASM 路线（Rust）可在未来重启，架构上已经是解耦的。

---

## 参考项目学习

### affaan-m/everything-claude-code
- 48 agents，182 skills
- Continuous Learning v2（pattern 持久化）
- AgentShield（1282 tests）
- token 优化指南
- manifest 驱动安装

### ruvnet/ruflo
- 100+ 专业化 Agent
- HNSW 向量记忆（AgentDB）
- 12 后台 Worker
- plugin marketplace
- 32 native + 21 npm plugins
- AIDefense 安全
- agent federation with mTLS

### ultraworkers/claw-code
- Rust 实现
- git worktree 工作空间隔离
- claw CLI agent harness

### openai/codex
- Go CLI
- 轻量级 coding agent
---

## E2E 完整路径验证

**运行：** `node e2e-test.js`

**验证结果（2026-05-05）：**
- Session 创建 → LLM 拆解（3 步骤）→ MCP 执行 → Judge 判断 → SQLite 持久化 ✅
- 重启后 Session + Steps 完整恢复 ✅
- 所有步骤：exec_command(mkdir) → write_file → read_file → 内容验证 ✅

**MVP 阻断项剩余：**
- [ ] 首次启动引导（填 API Key + 选存储后端）
- [ ] Windows Build 验证
- [ ] Session 自动恢复（autoResumeOnStartup 实现）
- [ ] 日志文件验证
- [ ] Auto-update 配置
