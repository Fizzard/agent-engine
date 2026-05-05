# Agent Engine 规格文档

## 目标

构建一个**真正能完成复杂任务的通用 Agent 引擎**。

现有 Agent 的问题：能完成简单任务，但步骤一多就需要人类接管。
原因：缺乏工作记忆、状态追踪、异常处理机制。

本引擎解决这个核心问题。

---

## 架构概览

```
┌─────────────────────────────────────────────┐
│              Agent Engine                    │
│                                             │
│  第一层：工作记忆（Session）                   │
│  第二层：状态机引擎（Executor）                │
│  第三层：异常处理层（Judge）                   │
│  第四层：记忆系统（Memory）                   │
│                                             │
│  外部：大模型（LLM）                          │
│        MCP 协议（工具）                        │
│        Electron IPC（通讯）                   │
└─────────────────────────────────────────────┘
```

---

## 第一层：工作记忆（Session）

### 职责

记录**当前任务**执行过程中的所有中间状态。

### 数据结构

```typescript
interface Step {
  id: string                    // 步骤唯一 ID
  name: string                  // 步骤名称
  action: string                // 动作类型：scan_files / read_file / write_file 等
  status: 'pending' | 'running' | 'success' | 'failed' | 'waiting'
  input: unknown                // 步骤输入参数
  output: unknown              // 步骤输出（完成后填入）
  error?: string               // 错误信息（失败时填入）
  attempts: number             // 尝试次数
  createdAt: number            // 创建时间戳
  completedAt?: number         // 完成时间戳
}

interface Session {
  id: string                    // Session 唯一 ID
  task: string                  // 用户原始任务描述
  status: 'running' | 'paused' | 'completed' | 'failed'
  currentStepId: string | null // 当前执行到哪一步
  steps: Step[]                // 所有步骤
  context: Record<string, unknown> // 跨步骤共享上下文
  createdAt: number
  updatedAt: number
}
```

### 核心能力

- **断点恢复**：任务中断后，根据 Session 数据从断点继续（依赖 Session 持久化）
- **步骤追溯**：任何一步的输入输出都可查
- **上下文传递**：步骤之间通过 `session.context` 共享数据

---

## 第二层：状态机引擎（Executor）

### 职责

控制任务执行的**流程**：拆解步骤、推进执行。

### 执行流程

```
用户提交任务
    ↓
Executor 调用 LLM 将任务拆解为步骤数组
    ↓
按顺序推进执行
    ↓
每个步骤完成后 → Judge 判断
    ↓
Judge 说成功 → 下一歩
Judge 说失败 → 重试 or 换方案 or 暂停
Judge 说完成 → 输出结果，Session 标记完成
```

### 任务拆解（LLM）

```typescript
// electron/llm.ts — buildDecomposePrompt
// LLM 输出格式示例：
[
  { "name": "扫描桌面文件", "action": "scan_files", "params": { "path": "D:\\Desktop" } },
  { "name": "读取文件内容", "action": "read_file", "params": { "path": "xxx" } }
]
```

---

## 第三层：异常处理层（Judge）

### 职责

每一步执行完成后，**判断结果**并决定下一步。

### 两层判断模式

**第一层：确定性规则检查（大方向，有任一匹配就触发 wait）**
```
- 不可逆操作（delete/move）→ 必须人类审核
- 系统关键目录（/System/C:/Windows/等）→ 必须人类审核
- 批量操作（>5个文件）→ 必须人类审核
```

**第二层：LLM 判断（细节）**
```
- 执行结果是否达到预期
- 是否需要重试（最多3次）
- 失败原因分类：临时错误 vs 方法本身有问题
- 换方案还是继续重试
```

### 判断结果

```typescript
type JudgeDecision = 
  | 'continue'    // 执行成功，继续下一步
  | 'retry'       // 失败但值得重试（最多3次）
  | 'substitute'  // 失败，需要换方案
  | 'wait'        // 需要人类审核
  | 'done'        // 任务已完成
```

### 人类审核触发条件

```
1. 确定性规则命中（不可逆操作/系统路径/批量>5）
2. 重试 3 次仍失败
3. Judge 返回 'wait' 时触发
```

### 审核界面

```
┌─────────────────────────────────────────────────┐
│  任务：帮我整理桌面上的 PDF 文件                  │
│  状态：第 3/5 步完成                             │
│                                                 │
│  已完成：                                        │
│  ✓ 第1步：扫描桌面文件                           │
│  ✓ 第2步：识别 PDF 文件（找到 12 个）             │
│  ✓ 第3步：按项目分组                             │
│                                                 │
│  待执行：                                        │
│  · 第4步：创建项目文件夹                         │
│  · 第5步：移动文件                               │
│                                                 │
│  ┌─────────────────────────────────────────┐   │
│  │ Agent 建议：                             │   │
│  │ 「检测到您有 3 个未分类的发票 PDF，        │   │
│  │   我将创建一个『财务』文件夹单独存放」     │   │
│  │                                          │   │
│  │   [批准并继续]  [修改方案]  [中断任务]     │   │
│  └─────────────────────────────────────────┘   │
└─────────────────────────────────────────────────┘
```

---

## 第四层：记忆系统（Memory）

### 职责

跨任务积累信息，包括执行轨迹、用户偏好、经验教训。

### 记忆类型

```typescript
type MemoryType = 'experience' | 'knowledge' | 'lesson'

interface LongTermMemory {
  id: string
  type: MemoryType
  content: string              // 记忆内容
  createdAt: number
  lastUsedAt: number
  useCount: number
}

interface UserPreferences {
  preferredLanguage: string     // 回复语言
  confirmThreshold: number      // 批量操作确认阈值（默认 5）
  excludedPaths: string[]      // 禁止操作的目录
  allowedExtensions: string[]   // 允许操作的文件类型
}
```

### 记忆检索

```typescript
// 任务开始前，从记忆系统检索相关内容（关键词匹配）
await memory.retrieve(query: string): Promise<LongTermMemory[]>

// 任务完成后，更新记忆系统
await memory.learnFromSession(session, outcome: 'success' | 'failed')
```

---

## Judge 配置

Judge 的确定性规则从 `config/judge-rules.json` 读取，支持以下配置项：

```json
{
  "deterministicRules": {
    "irreversibleActions": ["delete", "move", ...],
    "systemPaths": ["C:\\Windows", "/System", ...],
    "batchThreshold": 5
  },
  "approvalTriggers": {
    "maxRetries": 3,
    "checkpointEvery": 10,
    "requireOnIrreversible": true,
    "requireOnSystemPath": true,
    "requireOnBatch": true
  },
  "llm": {
    "model": "MiniMax-Text-01",
    "temperature": 0.7,
    "maxTokens": 2048,
    "timeoutMs": 30000
  }
}
```

修改配置文件后无需重新编译，重启应用即生效。

---

## MCP 工具接口

Agent 可调用的所有工具，定义在 `electron/mcp.ts`。

### 工具清单

| 工具名称 | 作用 | 关键参数 |
|---|---|---|
| `scan_files` | 递归扫描目录下的文件 | `path`（不含隐藏文件和 node_modules）|
| `read_file` | 读取文本文件内容 | `path`，支持编码参数 |
| `write_file` | 写入内容到文件 | `path`, `content` |
| `create_dir` | 创建目录（递归） | `path` |
| `move_file` | 移动文件 | `from`, `to` |
| `delete_file` | 删除文件 | `path` |
| `exec_command` | 执行受限系统命令 | `command`, `cwd`（仅白名单命令）|

### 权限控制

```
系统路径（全部拦截）：
  /System, /Library, /Windows, C:\Windows, C:\Program Files, /usr/sbin, /bin

危险命令（全部拦截）：
  rm -rf /, format, mkfs, dd if= 等

可读取文件类型（白名单）：
  .txt .md .json .js .ts .tsx .jsx .html .css .yaml .yml .xml .csv .log .vue .py .go .rs .java .c .cpp .h
```

### 执行命令白名单

```
dir, ls, mkdir, move, copy, type, cat, echo, pwd, cd, node, npm, git, python, python3, find, grep
```

---

## LLM 接口

### 环境变量

```bash
LLM_API_KEY=***          # MiniMax API Key（必填）
LLM_BASE_URL=...         # API 地址（默认 https://api.minimax.chat/v1）
LLM_MODEL=...            # 模型名（默认 MiniMax-Text-01）
```

### 容错机制

**LLM 请求重试策略（llm.ts）：**
- 请求超时（30s）/ 网络错误 / 5xx 服务器错误 → 等待 **30s** 后自动重试
- 最多重试 **3 次**
- 4xx 客户端错误（无效 Key、参数错误等）→ 直接失败，不重试

**各层容错：**
```
Judge 调用 LLM 失败 → 重试 3 次，每次间隔 30s
Executor 任务拆解失败 → 3 次重试后 Session 标记 failed
Executor 替代方案生成失败 → Session 标记 failed
LLM 响应解析失败 → 默认 continue，不中断流程
```

---

## 执行示例

```
用户：「帮我把桌面上的截图整理到 D:\Screenshots，按月份分组」

① Executor.decomposeTask() → LLM 返回步骤数组
   [scan_files, read_file, create_dir, move_file]

② 步骤1：scan_files({ path: "D:\\Desktop" })
   → Judge: 文件数=8 < 5，✅ continue

③ 步骤2-3：依次执行
   → Judge: 继续

④ 步骤4：create_dir({ path: "D:\\Screenshots" })
   → Judge: 确定性规则，✅ continue

⑤ 步骤5：move_file({ from, to })
   → Judge: 确定性规则 → wait（不可逆操作）
   → 弹出人类审核界面

⑥ 人类点击「批准」
   → Executor.approveStep() → 继续执行
   → Session 标记 completed
```

---

## 技术选型

- **语言**：TypeScript / Node.js
- **运行时**：Electron（桌面应用）
- **前端**：React 19 + Vite
- **LLM 接口**：统一抽象，支持 MiniMax / OpenAI 兼容 API
- **记忆存储**：JSON 文件（v1），支持扩展 SQLite

---

## 当前实现状态

### ✅ 已完成

- [x] Session 数据结构 + CRUD
- [x] Executor 顺序执行（LLM 拆解）
- [x] Judge 两层判断（确定性规则 + LLM）
- [x] Judge 规则配置化（config/judge-rules.json）
- [x] Session 持久化（JSON 文件，防抖写入）
- [x] 日志系统（electron-log，全局异常捕获）
- [x] 人类审核界面
- [x] MCP 工具接口（7个工具）
- [x] LLM 抽象层（MiniMax / OpenAI）
- [x] exec_command 沙箱（命令白名单 + 超时 30s）
- [x] LLM 请求超时重试（3次，每次等30s）
- [x] 用户配置界面（electron-store，API Key/规则可 UI 修改）

### ⚠️ 部分完成 / 待优化

- [ ] 记忆系统（仅基础 CRUD，未接入 SQLite，向量检索未实现）
- [ ] 替代方案生成（代码有实现，但执行效果待验证）

### ❌ 未开始

- [ ] 多步骤并行执行
- [ ] 分支/条件节点（if/else）
- [ ] 循环节点
- [ ] Session 超时和自动清理策略
- [ ] 断点恢复（依赖 Session 持久化）

---

## 目录结构

```
agent-engine/
├── electron/
│   ├── main.ts          # Electron 主进程
│   ├── preload.ts       # 渲染进程桥接
│   ├── session.ts       # Session 数据结构 + SessionManager（含持久化）
│   ├── executor.ts      # Executor 状态机
│   ├── judge.ts         # Judge 两层判断（从 config/ 读取规则）
│   ├── memory.ts        # Memory 记忆系统
│   ├── llm.ts           # LLM 调用封装
│   └── mcp.ts           # MCP 工具接口
├── src/
│   ├── App.tsx          # 主界面
│   └── components/      # React 组件
├── config/
│   └── judge-rules.json # Judge 确定性规则配置
├── scripts/
│   └── copy-config.js   # 构建时复制 config 到 dist-electron
└── AGENT-ENGINE-SPEC.md # 本文档
```
