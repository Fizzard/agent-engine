import Database from 'better-sqlite3'
import { v4 as uuidv4 } from 'uuid'
import { join } from 'path'
import { app } from 'electron'
import { existsSync } from 'fs'
import { readFile } from 'fs/promises'
import { Session, Step } from '../packages/agent-engine-core/src/types'
import { ISessionStore } from '../packages/agent-engine-core/src/session-store'

/**
 * Phase 3: SQLite Session 存储
 *
 * 替代 JSON 文件持久化，实现 ISessionStore 接口。
 *
 * 策略：
 * - 每个 step 执行前写记录（防崩溃）
 * - 状态变化立即落盘（WAL 模式保证原子性）
 * - current_step_id 精确跟踪断点
 * - 自动从旧 JSON 文件迁移数据
 */
export class SqliteSessionStore implements ISessionStore {
  private db!: Database.Database
  private storePath: string

  constructor() {
    const userDataPath = app.getPath('userData')
    this.storePath = join(userDataPath, 'sessions.db')
  }

  async init(userDataPath: string): Promise<void> {
    this.db = new Database(this.storePath)
    this.db.pragma('journal_mode = WAL')
    this.db.pragma('foreign_keys = ON')

    this.createTables()
    await this.migrateFromJson()
    console.log('[SqliteSessionStore] 初始化完成')
  }

  private createTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        task TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'running',
        current_step_id TEXT,
        context TEXT DEFAULT '{}',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS steps (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        action TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        input TEXT DEFAULT '{}',
        output TEXT,
        error TEXT,
        attempts INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL,
        completed_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_steps_session ON steps(session_id);
    `)
  }

  private async migrateFromJson(): Promise<void> {
    const jsonPath = this.storePath.replace('.db', '.json')
    if (!existsSync(jsonPath)) return

    try {
      const data = await readFile(jsonPath, 'utf-8')
      const sessions: Session[] = JSON.parse(data)
      if (sessions.length === 0) return

      const insertSession = this.db.prepare(`
        INSERT OR IGNORE INTO sessions (id, task, status, current_step_id, context, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      const insertStep = this.db.prepare(`
        INSERT OR IGNORE INTO steps (id, session_id, name, action, status, input, output, error, attempts, created_at, completed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)

      const migrateTx = this.db.transaction(() => {
        for (const s of sessions) {
          insertSession.run(
            s.id, s.task, s.status, s.currentStepId,
            JSON.stringify(s.context), s.createdAt, s.updatedAt
          )
          for (const step of s.steps) {
            insertStep.run(
              step.id, s.id, step.name, step.action, step.status,
              JSON.stringify(step.input), step.output ? JSON.stringify(step.output) : null,
              step.error || null, step.attempts, step.createdAt, step.completedAt || null
            )
          }
        }
      })

      migrateTx()
      console.log(`[SqliteSessionStore] 从 JSON 迁移了 ${sessions.length} 个 Session`)
    } catch (error) {
      console.warn('[SqliteSessionStore] 迁移失败，跳过:', error)
    }
  }

  // ============ Session 操作 ============

  createSession(task: string): Session {
    const now = Date.now()
    const id = `sess_${uuidv4().slice(0, 8)}`
    const session: Session = {
      id,
      task,
      status: 'running',
      currentStepId: null,
      steps: [],
      context: {},
      createdAt: now,
      updatedAt: now
    }

    this.db.prepare(`
      INSERT INTO sessions (id, task, status, current_step_id, context, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, task, 'running', null, '{}', now, now)

    return session
  }

  getSession(sessionId: string): Session | undefined {
    const row = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as any
    if (!row) return undefined
    return this.rowToSession(row)
  }

  listSessions(): Session[] {
    const rows = this.db.prepare('SELECT * FROM sessions ORDER BY created_at DESC').all() as any[]
    return rows.map(r => this.rowToSession(r))
  }

  updateSession(sessionId: string, updates: Partial<Session>): Session | undefined {
    const now = Date.now()
    const fields: string[] = ['updated_at = ?']
    const values: any[] = [now]

    if (updates.status !== undefined) { fields.push('status = ?'); values.push(updates.status) }
    if (updates.currentStepId !== undefined) { fields.push('current_step_id = ?'); values.push(updates.currentStepId) }
    if (updates.context !== undefined) { fields.push('context = ?'); values.push(JSON.stringify(updates.context)) }
    values.push(sessionId)

    this.db.prepare(`UPDATE sessions SET ${fields.join(', ')} WHERE id = ?`).run(...values)
    return this.getSession(sessionId)
  }

  // ============ Step 操作 ============

  addStep(sessionId: string, step: Omit<Step, 'id' | 'attempts' | 'createdAt'> & { action: string }): Step | undefined {
    const now = Date.now()
    const id = `step_${uuidv4().slice(0, 8)}`
    const newStep: Step = {
      ...step,
      id,
      attempts: 0,
      createdAt: now,
      action: step.action || 'unknown'
    }

    this.db.prepare(`
      INSERT INTO steps (id, session_id, name, action, status, input, output, attempts, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      id, sessionId, newStep.name, newStep.action, newStep.status,
      JSON.stringify(newStep.input), newStep.output ? JSON.stringify(newStep.output) : null, now
    )

    this.db.prepare('UPDATE sessions SET current_step_id = ?, updated_at = ? WHERE id = ?')
      .run(id, now, sessionId)

    return newStep
  }

  updateStep(sessionId: string, stepId: string, updates: Partial<Step>): Step | undefined {
    const now = Date.now()
    const fields: string[] = []
    const values: any[] = []

    if (updates.status !== undefined) { fields.push('status = ?'); values.push(updates.status) }
    if (updates.name !== undefined) { fields.push('name = ?'); values.push(updates.name) }
    if (updates.input !== undefined) { fields.push('input = ?'); values.push(JSON.stringify(updates.input)) }
    if (updates.output !== undefined) { fields.push('output = ?'); values.push(JSON.stringify(updates.output)) }
    if (updates.error !== undefined) { fields.push('error = ?'); values.push(updates.error) }
    if (updates.attempts !== undefined) { fields.push('attempts = ?'); values.push(updates.attempts) }
    if (updates.completedAt !== undefined) { fields.push('completed_at = ?'); values.push(updates.completedAt) }

    if (fields.length === 0) return this.getStep(sessionId, stepId)

    values.push(stepId)
    this.db.prepare(`UPDATE steps SET ${fields.join(', ')} WHERE id = ?`).run(...values)

    if (updates.status === 'running') {
      this.db.prepare('UPDATE sessions SET current_step_id = ?, updated_at = ? WHERE id = ?')
        .run(stepId, now, sessionId)
    } else if (updates.status === 'success' || updates.status === 'failed') {
      const nextRow = this.db.prepare(`
        SELECT id FROM steps WHERE session_id = ? AND status = 'pending' ORDER BY created_at ASC LIMIT 1
      `).get(sessionId) as any
      const nextStepId = nextRow?.id || null
      this.db.prepare('UPDATE sessions SET current_step_id = ?, updated_at = ? WHERE id = ?')
        .run(nextStepId, now, sessionId)
    }

    return this.getStep(sessionId, stepId)
  }

  getStep(sessionId: string, stepId: string): Step | undefined {
    const row = this.db.prepare('SELECT * FROM steps WHERE id = ? AND session_id = ?')
      .get(stepId, sessionId) as any
    if (!row) return undefined
    return this.rowToStep(row)
  }

  getNextPendingStep(sessionId: string): Step | undefined {
    const row = this.db.prepare(`
      SELECT * FROM steps WHERE session_id = ? AND status = 'pending' ORDER BY created_at ASC LIMIT 1
    `).get(sessionId) as any
    return row ? this.rowToStep(row) : undefined
  }

  getCurrentStep(sessionId: string): Step | undefined {
    const row = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as any
    if (!row?.current_step_id) return undefined
    return this.getStep(sessionId, row.current_step_id)
  }

  close(): void {
    this.db?.close()
  }

  // ============ 内部转换 ============

  private rowToSession(row: any): Session {
    const stepRows = this.db.prepare('SELECT * FROM steps WHERE session_id = ? ORDER BY created_at ASC')
      .all(row.id) as any[]
    return {
      id: row.id,
      task: row.task,
      status: row.status,
      currentStepId: row.current_step_id,
      steps: stepRows.map(s => this.rowToStep(s)),
      context: JSON.parse(row.context || '{}'),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }
  }

  private rowToStep(row: any): Step {
    return {
      id: row.id,
      name: row.name,
      action: row.action,
      status: row.status,
      input: JSON.parse(row.input || '{}'),
      output: row.output ? JSON.parse(row.output) : null,
      error: row.error || undefined,
      attempts: row.attempts,
      createdAt: row.created_at,
      completedAt: row.completed_at || undefined
    }
  }
}
