/**
 * 全局类型定义 — 所有核心类型在此文件定义一次
 * 不依赖其他模块，避免循环引用
 */
import { ISessionStore } from './session-store'

export type { ISessionStore }

// ======================
// Session / Step
// ======================
export interface Step {
  id: string
  name: string
  action: string
  status: 'pending' | 'running' | 'success' | 'failed' | 'waiting'
  input: unknown
  output: unknown
  error?: string
  attempts: number
  createdAt: number
  completedAt?: number
}

export interface Session {
  id: string
  task: string
  status: 'running' | 'paused' | 'completed' | 'failed'
  currentStepId: string | null
  steps: Step[]
  context: Record<string, unknown>
  createdAt: number
  updatedAt: number
}

// ======================
// MCP Tool 接口
// ======================
export interface ToolResult {
  success: boolean
  data?: unknown
  error?: string
}

export interface ToolContext {
  sessionId: string
  stepId: string
}

export type ToolHandler = (
  params: Record<string, unknown>,
  context: ToolContext
) => Promise<ToolResult>

export interface ToolDefinition {
  name: string
  description: string
  params: Record<string, {
    type: string
    description: string
    required: boolean
  }>
}

// ======================
// Judge 接口
// ======================
export type JudgeDecision =
  | 'continue'
  | 'retry'
  | 'substitute'
  | 'wait'
  | 'done'

export interface JudgeResult {
  decision: JudgeDecision
  reason?: string
  output?: unknown
  maxAttempts?: number
  alternative?: string
}

// ======================
// LLM 接口
// ======================
export interface Message {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface ChatOptions {
  model?: string
  temperature?: number
  maxTokens?: number
}

// ======================
// Continuous Learning 接口
// ======================
export interface SkillPattern {
  id: string
  name: string
  taskType: string
  triggerKeywords: string[]
  toolSequence: string[]
  contextRequirements: string[]
  successRate: number
  usageCount: number
  lastUsedAt: number
  hints: string
  createdAt: number
  updatedAt: number
}

export interface MatchResult {
  pattern: SkillPattern
  score: number
  matchedKeywords: string[]
}

// ======================
// Executor 配置
// ======================
export interface ExecutorConfig {
  maxRetries?: number
  temperature?: number
}

// ======================
// 引擎事件
// ======================
export type EngineEvent =
  | { type: 'stepChanged'; sessionId: string; step: Step }
  | { type: 'needsApproval'; sessionId: string; step: Step; reason: string }
  | { type: 'completed'; sessionId: string }
  | { type: 'failed'; sessionId: string; reason?: string }
  | { type: 'paused'; sessionId: string }
  | { type: 'resumed'; sessionId: string }
  | { type: 'cancelled'; sessionId: string; reason?: string }
