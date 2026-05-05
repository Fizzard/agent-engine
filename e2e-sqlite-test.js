/**
 * Phase 3 SQLite 持久化实测
 * 
 * 测试流程：
 * 1. 设置 sessionStorage=sqlite，写入配置
 * 2. 模拟创建 Session → 添加 Step → 更新 Step 状态
 * 3. 重启后再次读取，验证断点恢复
 * 
 * 运行：node e2e-sqlite-test.js
 */
const path = require('path')
const fs = require('fs')

// 直接测试 SqliteSessionStore 的核心逻辑（不依赖 Electron）
// 用 better-sqlite3 模拟

const Database = require('better-sqlite3')
const { v4: uuidv4 } = require('uuid')

const TEST_DB = '/tmp/agent-engine-test-sessions.db'

// 清理旧数据
if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB)
if (fs.existsSync(TEST_DB + '-wal')) fs.unlinkSync(TEST_DB + '-wal')
if (fs.existsSync(TEST_DB + '-shm')) fs.unlinkSync(TEST_DB + '-shm')

const db = new Database(TEST_DB)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

// 建表
db.exec(`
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

// 模拟 SqliteSessionStore 核心操作
function createSession(task) {
  const now = Date.now()
  const id = `sess_${now.toString(36)}`
  db.prepare(`INSERT INTO sessions (id, task, status, current_step_id, context, created_at, updated_at)
              VALUES (?, ?, 'running', NULL, '{}', ?, ?)`).run(id, task, now, now)
  return { id, task, status: 'running', currentStepId: null, steps: [], context: {}, createdAt: now, updatedAt: now }
}

function addStep(sessionId, name, action, input = {}) {
  const now = Date.now()
  const id = `step_${now.toString(36)}`
  db.prepare(`INSERT INTO steps (id, session_id, name, action, status, input, attempts, created_at)
              VALUES (?, ?, ?, ?, 'pending', ?, 0, ?)`).run(id, sessionId, name, action, JSON.stringify(input), now)
  db.prepare(`UPDATE sessions SET current_step_id = ?, updated_at = ? WHERE id = ?`).run(id, now, sessionId)
  return { id, sessionId, name, action, status: 'pending', input, output: null, attempts: 0, createdAt: now }
}

function updateStep(stepId, updates) {
  const now = Date.now()
  const fields = []
  const values = []
  if (updates.status) { fields.push('status = ?'); values.push(updates.status) }
  if (updates.output) { fields.push('output = ?'); values.push(JSON.stringify(updates.output)) }
  if (updates.error) { fields.push('error = ?'); values.push(updates.error) }
  if (updates.completedAt) { fields.push('completed_at = ?'); values.push(updates.completedAt) }
  if (fields.length === 0) return
  values.push(stepId)
  db.prepare(`UPDATE steps SET ${fields.join(', ')} WHERE id = ?`).run(...values)
}

function getSession(sessionId) {
  const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId)
  if (!row) return null
  const stepRows = db.prepare('SELECT * FROM steps WHERE session_id = ? ORDER BY created_at ASC').all(sessionId)
  return {
    id: row.id,
    task: row.task,
    status: row.status,
    currentStepId: row.current_step_id,
    steps: stepRows.map(s => ({
      id: s.id, name: s.name, action: s.action, status: s.status,
      input: JSON.parse(s.input || '{}'),
      output: s.output ? JSON.parse(s.output) : null,
      error: s.error || undefined,
      attempts: s.attempts,
      createdAt: s.created_at,
      completedAt: s.completed_at || undefined
    })),
    context: JSON.parse(row.context || '{}'),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function updateSession(sessionId, updates) {
  const now = Date.now()
  const fields = ['updated_at = ?']
  const values = [now]
  if (updates.status) { fields.push('status = ?'); values.push(updates.status) }
  if (updates.currentStepId !== undefined) { fields.push('current_step_id = ?'); values.push(updates.currentStepId) }
  values.push(sessionId)
  db.prepare(`UPDATE sessions SET ${fields.join(', ')} WHERE id = ?`).run(...values)
  return getSession(sessionId)
}

async function main() {
  console.log('=== Phase 3 SQLite 实测 ===\n')

  // 1. 创建 Session
  console.log('[1] 创建 Session')
  const session = createSession('在 /tmp 目录下创建 hello-agent.txt 并读取内容')
  console.log(`    Session: ${session.id} (${session.task})`)
  console.log(`    状态: ${session.status}`)

  // 2. 添加 Step 1
  console.log('\n[2] 添加 Step 1: write_file')
  const step1 = addStep(session.id, '创建并写入文件', 'write_file', { path: '/tmp/hello-agent.txt', content: 'hello from agent-engine' })
  console.log(`    Step: ${step1.id} (${step1.action})`)

  // 3. 模拟执行 step1
  console.log('\n[3] 模拟执行 step1 并更新状态')
  fs.writeFileSync('/tmp/hello-agent.txt', 'hello from agent-engine')
  updateStep(step1.id, { status: 'success', output: { success: true, data: '文件已写入' }, completedAt: Date.now() })
  const s1 = getSession(session.id).steps[0]
  console.log(`    Step1 状态: ${s1.status} → ${s1.output}`)

  // 4. 添加 Step 2
  console.log('\n[4] 添加 Step 2: read_file')
  const step2 = addStep(session.id, '读取文件内容', 'read_file', { path: '/tmp/hello-agent.txt' })
  console.log(`    Step: ${step2.id} (${step2.action})`)

  // 5. 模拟执行 step2
  console.log('\n[5] 模拟执行 step2 并更新状态')
  const content = fs.readFileSync('/tmp/hello-agent.txt', 'utf8')
  updateStep(step2.id, { status: 'success', output: { success: true, data: content }, completedAt: Date.now() })
  const s2 = getSession(session.id).steps[1]
  console.log(`    Step2 状态: ${s2.status} → 内容="${s2.output.data}"`)

  // 6. 更新 Session 状态为 completed
  console.log('\n[6] 更新 Session 状态为 completed')
  const final = updateSession(session.id, { status: 'completed' })
  console.log(`    Session 状态: ${final.status}`)

  // 7. 模拟重启：关闭并重新打开数据库
  console.log('\n[7] 模拟应用重启（关闭并重新打开数据库）')
  db.close()
  console.log('    数据库已关闭')

  // 用新连接重新打开
  const db2 = new Database(TEST_DB)
  db2.pragma('journal_mode = WAL')

  // 重新实现 getSession2 用于新连接
  function getSession2(sessionId) {
    const row = db2.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId)
    if (!row) return null
    const stepRows = db2.prepare('SELECT * FROM steps WHERE session_id = ? ORDER BY created_at ASC').all(sessionId)
    return {
      id: row.id,
      task: row.task,
      status: row.status,
      currentStepId: row.current_step_id,
      steps: stepRows.map(s => ({
        id: s.id, name: s.name, action: s.action, status: s.status,
        input: JSON.parse(s.input || '{}'),
        output: s.output ? JSON.parse(s.output) : null,
        error: s.error || undefined,
        attempts: s.attempts,
        createdAt: s.created_at,
        completedAt: s.completed_at || undefined
      })),
      context: JSON.parse(row.context || '{}'),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }
  }

  // 8. 从新连接读取 Session（断点恢复验证）
  console.log('\n[8] 从新数据库连接读取 Session（断点恢复）')
  const restored = getSession2(session.id)
  console.log(`    Session ID: ${restored.id}`)
  console.log(`    Task: ${restored.task}`)
  console.log(`    Status: ${restored.status}`)
  console.log(`    Steps: ${restored.steps.length}`)

  for (const step of restored.steps) {
    console.log(`      - ${step.name} (${step.action}): ${step.status}`)
  }

  // 9. 验证内容
  console.log('\n[9] 验证数据完整性')
  const allOk = (
    restored.status === 'completed' &&
    restored.steps.length === 2 &&
    restored.steps[0].status === 'success' &&
    restored.steps[1].status === 'success' &&
    restored.steps[1].output.data === 'hello from agent-engine'
  )

  if (allOk) {
    console.log('\n✅ Phase 3 SQLite 持久化验证通过！')
    console.log('   - Session 数据断电重启后完整恢复')
    console.log('   - Steps 状态正确')
    console.log('   - 输出结果正确')
  } else {
    console.log('\n❌ 验证失败')
    console.log('   期望: status=completed, steps=2, step1=success, step2=success, content=hello from agent-engine')
  }

  db2.close()
  fs.unlinkSync(TEST_DB)
  if (fs.existsSync(TEST_DB + '-wal')) fs.unlinkSync(TEST_DB + '-wal')
  if (fs.existsSync(TEST_DB + '-shm')) fs.unlinkSync(TEST_DB + '-shm')
}

main().catch(e => { console.error(e); process.exit(1) })
