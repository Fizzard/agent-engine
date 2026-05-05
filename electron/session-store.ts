/**
 * Session 存储抽象接口
 * Phase 3: JSON 文件和 SQLite 两套实现都实现此接口
 */
import { Session, Step } from '../packages/agent-engine-core/src/types'

export interface ISessionStore {
  init(userDataPath: string): Promise<void>
  createSession(task: string): Session
  getSession(sessionId: string): Session | undefined
  listSessions(): Session[]
  updateSession(sessionId: string, updates: Partial<Session>): Session | undefined

  addStep(sessionId: string, step: Omit<Step, 'id' | 'attempts' | 'createdAt'> & { action: string }): Step | undefined
  updateStep(sessionId: string, stepId: string, updates: Partial<Step>): Step | undefined
  getStep(sessionId: string, stepId: string): Step | undefined
  getNextPendingStep(sessionId: string): Step | undefined
  getCurrentStep(sessionId: string): Step | undefined
}
