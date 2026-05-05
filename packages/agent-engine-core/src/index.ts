/**
 * agent-engine-core
 *
 * 核心引擎导出入口
 *
 * 使用示例：
 *
 *   import { Executor, Judge, SessionManager } from 'agent-engine-core'
 *   const store = new SessionManager()
 *   await store.init(userDataPath)
 *   const executor = new Executor(store, new Judge())
 *   executor.execute(session)
 */

// Core types
// (Session, Step, ISessionStore, JudgeResult, etc. are all in types.ts)
export * from './types'
export * from './session-store'

// Core engine
export { Executor } from './executor'
export { SessionManager } from './session-manager'

// Judge
export { Judge } from './judge'
export type { JudgeConfig } from './judge'

// MCP Tools
export { executeTool, getTool, getAllTools } from './mcp'

// LLM
export { chat, buildDecomposePrompt, buildHintPrompt, buildJudgePrompt, buildExtractPrompt } from './llm'

// Learning Engine
export { LearningEngine } from './learning/learning-engine'
export { PatternStorage } from './learning/skill-storage'
export { SkillMatcher } from './learning/skill-matcher'
export { extractSessionRecord } from './learning/session-reviewer'
export { extractPattern } from './learning/pattern-extractor'
