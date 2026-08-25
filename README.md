# Agent Engine

通用 Agent 引擎 - 能完成复杂任务的桌面应用

[English](./README_EN.md) | 中文

> **核心能力**：让 Agent 从"能回答"到"能真正完成复杂任务"——通过工作记忆、状态机和异常处理，解决多步骤任务易中断、需要人类接管的行业痛点。

---

## 🏗️ 架构总览

```mermaid
graph TD
    UI["Electron + React 桌面端<br/>日志轮转 · 自动更新 · 快速配置"]
    Engine["Agent Engine 核心"]
    Memory["工作记忆 Session<br/>任务中间状态可追溯"]
    Executor["状态机引擎<br/>任务拆解 · 自动推进"]
    Judge["Judge 异常处理层<br/>成功 / 失败 / 重试 / 换方案"]
    Agents["6 专业 Agent<br/>General / Debug / Build<br/>Testing / CodeReview / File"]
    Tools["MCP 协议 · 10+ 工具<br/>文件读写 · 代码执行 · Git · npm"]
    Sandbox["安全沙箱<br/>命令白名单 · SSRF 防护 · 超时 · 输出截断"]
    LLM["外部大模型接口"]
    DB[("SQLite 持久化<br/>断点续传 · 重启恢复")]

    UI --> Engine
    Engine --> Memory
    Engine --> Executor
    Executor --> Judge
    Judge --> Agents
    Agents --> Tools
    Tools --> Sandbox
    Engine <--> LLM
    Memory --> DB
```

**工作流**：UI 下达复杂任务 → 状态机拆解并推进 → Judge 判定每一步成败 → 自动路由到领域 Agent → 经 MCP 工具执行（沙箱隔离）→ Session 记忆全程持久化，中断可续传。

---

## ✨ 特性亮点

### 🧠 真正的任务完成能力
- **工作记忆（Session）**：记录执行过程中所有中间状态，步骤可追溯
- **状态机引擎（Executor）**：智能拆解、自动推进，不依赖人类接管
- **异常处理层（Judge）**：自动判断成功/失败/重试/换方案，形成决策闭环

### 🔧 工具生态与安全
- **MCP 协议支持**：内置 10+ 工具（文件读写、代码执行、Git、npm 等），可扩展
- **安全沙箱**：命令白名单、输出截断、超时控制
- **SSRF 防护**：HTTP 请求自动检测和拦截恶意地址

### 💾 持久化与恢复
- **SQLite 持久化**：重启不丢数据，Session 自动恢复
- **断点续传**：任务中断后从断点继续
- **日志轮转**：5MB 自动切割，方便排查

### 🖥️ 桌面应用体验
- **Electron + React**：原生桌面体验
- **首次引导**：开箱即用，快速配置
- **Auto-update**：自动检测更新，一键升级

---

## 📦 快速开始

```bash
# 前置要求：Node.js >= 18, npm >= 9
git clone https://github.com/Fizzard/agent-engine.git
cd agent-engine
npm install

# 开发模式
npm run dev

# 构建
npm run build
```

---

## 📁 项目结构

```
├── electron/        # Electron 桌面端
├── src/             # 核心源码（记忆/状态机/Judge/Agent 路由）
├── packages/        # MCP 工具包
├── config/          # 配置
├── scripts/         # 构建脚本
├── AGENT-ENGINE-SPEC.md   # 技术规格
├── PROGRESS.md      # 开发进度
```

---

## 🧪 测试

```bash
npm test          # 单元/端到端测试（含 SQLite 持久化、MCP 工具链）
```

---

## 📄 文档

- [技术规格 AGENT-ENGINE-SPEC.md](./AGENT-ENGINE-SPEC.md)
- [开发进度 PROGRESS.md](./PROGRESS.md)
- [贡献指南 CONTRIBUTING.md](./CONTRIBUTING.md)

---

## 🎯 项目定位

现有 Agent 的普遍问题：**能完成简单任务，但步骤一多就需要人类接管**。本引擎通过工作记忆、状态机、Judge 异常处理这三大机制，让 Agent 具备长时间自动驾驶的能力——这是把 AI 拉进真实生产环境的关键一步。

*License: MIT*
