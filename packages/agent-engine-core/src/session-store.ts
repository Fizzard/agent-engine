/**
 * ISessionStore 接口（核心可复用）
 */
import { Session, Step } from './types'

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
