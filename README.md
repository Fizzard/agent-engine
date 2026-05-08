# Agent Engine

通用 Agent 引擎 - 能完成复杂任务的桌面应用

[English](./README_EN.md) | 中文

---

## 🎯 项目目标

构建一个**真正能完成复杂任务的通用 Agent 引擎**。

现有 Agent 的问题：能完成简单任务，但步骤一多就需要人类接管。
原因：缺乏工作记忆、状态追踪、异常处理机制。

本引擎解决这个核心问题。

---

## ✨ 特性

### 🧠 真正的任务完成能力

- **工作记忆（Session）**：记录任务执行过程中的所有中间状态，步骤可追溯
- **状态机引擎（Executor）**：控制任务执行流程，智能拆解、自动推进
- **异常处理层（Judge）**：自动判断成功/失败/重试/换方案

### 🔧 强大的工具生态

- **MCP 协议支持**：内置 10+ 工具（文件读写、代码执行、Git、npm 等）
- **安全沙箱**：命令白名单、输出截断、超时控制
- **SSRF 防护**：HTTP 请求自动检测和拦截恶意地址

### 💾 持久化与恢复

- **SQLite 持久化**：重启不丢数据，Session 自动恢复
- **断点续传**：任务中断后可从断点继续
- **日志轮转**：5MB 自动切割，方便排查问题

### 🤖 智能路由

- **6 个专业 Agent**：GeneralAgent / DebugAgent / BuildAgent / TestingAgent / CodeReviewAgent / FileAgent
- **自动任务分解**：根据任务类型智能路由到对应专家

### 🖥️ 桌面应用体验

- **Electron + React**：原生桌面体验
- **首次引导**：开箱即用，快速配置
- **Auto-update**：自动检测更新，一键升级

---

## 🏗️ 架构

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

### 核心模块

| 模块 | 路径 | 职责 |
|------|------|------|
| executor | packages/agent-engine-core/src/executor.ts | 任务执行状态机 |
| judge | packages/agent-engine-core/src/judge.ts | 异常判断与恢复 |
| session-manager | packages/agent-engine-core/src/session-manager.ts | Session 生命周期 |
| llm | packages/agent-engine-core/src/llm.ts | LLM 调用与提示词 |
| mcp | packages/agent-engine-core/src/mcp.ts | MCP 工具管理 |

---

## 📦 安装

### 前置要求

- Node.js >= 18
- npm >= 9
- 模型 API Key（本项目使用 MiniMax API）

### 安装步骤

```bash
# 克隆项目
git clone https://github.com/Fizzard/agent-engine.git
cd agent-engine

# 安装依赖
npm install

# 开发模式运行
npm run dev
```

### 构建桌面应用

```bash
# 构建 AppImage（Linux）
npm run build

# 构建完成后在 release/ 目录找到 AgentEngine-1.0.0.AppImage
```

---

## 🚀 快速开始

### 首次使用

1. 启动应用后进入首次引导界面
2. 输入你的模型 API Key（支持 MiniMax API）
3. 开始使用

### 基本使用

1. 在输入框描述你的任务
2. Agent 自动拆解任务并执行
3. 每一步执行结果实时展示
4. 可随时暂停/恢复/取消任务

### 配置说明

| 配置项 | 说明 |
|--------|------|
| API Key | 你的模型 API Key |
| 模型名称 | 默认使用 MiniMax-M2.7 |
| 沙箱超时 | 单个命令执行超时时间（默认 10s） |
| 输出截断 | 单次输出最大长度（默认 10KB） |

---

## 🛠️ 技术栈

| 层级 | 技术 |
|------|------|
| 桌面框架 | Electron 34 |
| 前端 | React 19 + TypeScript |
| 构建工具 | Vite + vite-plugin-electron |
| 数据库 | better-sqlite3 |
| 日志 | electron-log |
| 更新 | electron-updater |

---

## 🔒 安全

- **命令白名单**：只允许预定义的安全命令
- **沙箱隔离**：进程级隔离，危险操作自动拦截
- **输出截断**：防止恶意长输出攻击
- **SSRF 防护**：HTTP 请求目标地址检测

---

## 📁 项目结构

```
agent-engine/
├── packages/
│   └── agent-engine-core/     # 核心引擎（executor/judge/llm/mcp）
├── electron/                  # Electron 主进程
│   ├── main.ts               # 主进程入口
│   ├── sqlite-session-store.ts # SQLite 持久化
│   └── config-store.ts       # 配置管理
├── src/                       # React UI
│   ├── components/           # UI 组件
│   └── App.tsx               # 应用入口
├── config/                    # 沙箱配置
├── release/                   # 构建输出
└── e2e-*.js                  # 端到端测试
```

---

## 🧪 测试

```bash
# 运行所有 E2E 测试
npm run test

# 核心引擎测试
node e2e-test.js

# MCP 工具测试
node e2e-mcp-test.js

# SQLite 持久化测试
node e2e-sqlite-persistence-test.js
```

---

## 🤝 贡献

欢迎提交 Pull Request 或 Issue！

查看 [CONTRIBUTING.md](./CONTRIBUTING.md) 了解贡献流程。

---

## 📄 许可证

本项目使用 ISC 许可证 - 查看 [LICENSE](./LICENSE) 了解更多

---

## 🔗 相关链接

- [GitHub 仓库](https://github.com/Fizzard/agent-engine)
- [问题反馈](https://github.com/Fizzard/agent-engine/issues)
- [版本历史](./PROGRESS.md)
