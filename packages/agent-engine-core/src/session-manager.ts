/**
 * In-memory Session store (JSON file persistence)
 *
 * Node.js / Electron 共用，Electron 打包后也可以用。
 * 需要持久化时替换为 SqliteSessionStore。
 */
import { v4 as uuidv4 } from 'uuid'
import { readFile, writeFile, mkdir } from 'fs/promises'
import { existsSync } from 'fs'
import { join } from 'path'
import { Session, Step, ISessionStore } from './types'

export class SessionManager implements ISessionStore {
  private sessions: Map<string, Session> = new Map()
  private storePath: string = ''
  private saveDebounceTimer: NodeJS.Timeout | null = null

  async init(userDataPath: string): Promise<void> {
    this.storePath = join(userDataPath, 'sessions.json')
    await mkdir(userDataPath, { recursive: true })
    if (existsSync(this.storePath)) {
      try {
        const data = await readFile(this.storePath, 'utf-8')
        const sessions: Session[] = JSON.parse(data)
        for (const s of sessions) this.sessions.set(s.id, s)
        console.log(`[SessionManager] 加载了 ${sessions.length} 个 Session`)
      } catch (e) {
        console.error('[SessionManager] 加载失败:', e)
      }
    }
  }

  private async persist(): Promise<void> {
    if (this.saveDebounceTimer) clearTimeout(this.saveDebounceTimer)
    this.saveDebounceTimer = setTimeout(async () => {
      try {
        const sessions = Array.from(this.sessions.values())
        await writeFile(this.storePath, JSON.stringify(sessions, null, 2), 'utf-8')
      } catch (e) {
        console.error('[SessionManager] 保存失败:', e)
      }
    }, 500)
  }

  createSession(task: string): Session {
    const session: Session = {
      id: `sess_${uuidv4().slice(0, 8)}`,
      task,
      status: 'running',
      currentStepId: null,
      steps: [],
      context: {},
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
    this.sessions.set(session.id, session)
    this.persist()
    return session
  }

  getSession(id: string): Session | undefined {
    return this.sessions.get(id)
  }

  listSessions(): Session[] {
    return Array.from(this.sessions.values()).sort((a, b) => b.createdAt - a.createdAt)
  }

  updateSession(id: string, updates: Partial<Session>): Session | undefined {
    const s = this.sessions.get(id)
    if (!s) return undefined
    const updated = { ...s, ...updates, updatedAt: Date.now() }
    this.sessions.set(id, updated)
    this.persist()
    return updated
  }

  addStep(sessionId: string, step: Omit<Step, 'id' | 'attempts' | 'createdAt'> & { action: string }): Step | undefined {
    const s = this.sessions.get(sessionId)
    if (!s) return undefined
    const newStep: Step = {
      ...step,
      id: `step_${uuidv4().slice(0, 8)}`,
      attempts: 0,
      createdAt: Date.now(),
      action: step.action || 'unknown'
    }
    s.steps.push(newStep)
    s.updatedAt = Date.now()
    this.persist()
    return newStep
  }

  updateStep(sessionId: string, stepId: string, updates: Partial<Step>): Step | undefined {
    const s = this.sessions.get(sessionId)
    if (!s) return undefined
    const idx = s.steps.findIndex(st => st.id === stepId)
    if (idx === -1) return undefined
    const updated = { ...s.steps[idx], ...updates }
    s.steps[idx] = updated
    s.updatedAt = Date.now()
    if (updates.status === 'running') s.currentStepId = stepId
    else if (updates.status === 'success' || updates.status === 'failed') {
      const next = s.steps.find(st => st.status === 'pending')
      s.currentStepId = next?.id || null
    }
    this.persist()
    return updated
  }

  getStep(sessionId: string, stepId: string): Step | undefined {
    return this.sessions.get(sessionId)?.steps.find(s => s.id === stepId)
  }

  getNextPendingStep(sessionId: string): Step | undefined {
    return this.sessions.get(sessionId)?.steps.find(s => s.status === 'pending')
  }

  getCurrentStep(sessionId: string): Step | undefined {
    const s = this.sessions.get(sessionId)
    if (!s?.currentStepId) return undefined
    return s.steps.find(st => st.id === s.currentStepId)
  }
}
