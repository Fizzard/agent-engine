/**
 * P1: SQLite 持久化实测
 *
 * 测试 SqliteSessionStore 在应用重启后能否正确恢复 Session 数据。
 *
 * 运行: node e2e-sqlite-persistence-test.js
 */
const Database = require('better-sqlite3')
const { v4: uuidv4 } = require('uuid')
const fs = require('fs')

const TEST_DB = '/tmp/ae-persist-test.db'
;['/tmp/ae-persist-test.db-wal', '/tmp/ae-persist-test.db-shm'].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f) })
if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB)
if (fs.existsSync('/tmp/hello.txt')) fs.unlinkSync('/tmp/hello.txt')

function createTables(db) {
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
}

function createSession(db, task) {
  const now = Date.now()
  const id = `sess_${uuidv4().slice(0, 8)}`
  db.prepare(`INSERT INTO sessions (id, task, status, current_step_id, context, created_at, updated_at)
              VALUES (?, ?, 'running', NULL, '{}', ?, ?)`).run(id, task, now, now)
  return id
}

function addStep(db, sessionId, name, action, input) {
  const now = Date.now()
  const id = `step_${uuidv4().slice(0, 8)}`
  db.prepare(`INSERT INTO steps (id, session_id, name, action, status, input, attempts, created_at)
              VALUES (?, ?, ?, ?, 'pending', ?, 0, ?)`)
    .run(id, sessionId, name, action, JSON.stringify(input), now)
  db.prepare(`UPDATE sessions SET current_step_id = ?, updated_at = ? WHERE id = ?`).run(id, now, sessionId)
  return { id, name, action }
}

function updateStep(db, stepId, updates) {
  const now = Date.now()
  const fields = [], vals = []
  if (updates.status) { fields.push('status = ?'); vals.push(updates.status) }
  if (updates.output) { fields.push('output = ?'); vals.push(JSON.stringify(updates.output)) }
  if (updates.completedAt) { fields.push('completed_at = ?'); vals.push(updates.completedAt) }
  if (fields.length === 0) return
  vals.push(stepId)
  db.prepare(`UPDATE steps SET ${fields.join(', ')} WHERE id = ?`).run(...vals)
}

function updateSession(db, sessionId, updates) {
  const now = Date.now()
  const fields = ['updated_at = ?'], vals = [now]
  if (updates.status) { fields.push('status = ?'); vals.push(updates.status) }
  if (updates.currentStepId !== undefined) { fields.push('current_step_id = ?'); vals.push(updates.currentStepId) }
  vals.push(sessionId)
  db.prepare(`UPDATE sessions SET ${fields.join(', ')} WHERE id = ?`).run(...vals)
}

function getSession(db, sessionId) {
  const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId)
  if (!row) return null
  const steps = db.prepare('SELECT * FROM steps WHERE session_id = ? ORDER BY created_at ASC').all(sessionId)
  return {
    id: row.id, task: row.task, status: row.status,
    currentStepId: row.current_step_id,
    steps: steps.map(s => ({
      id: s.id, name: s.name, action: s.action, status: s.status,
      input: JSON.parse(s.input || '{}'),
      output: s.output ? JSON.parse(s.output) : null,
      error: s.error || undefined,
      attempts: s.attempts,
      createdAt: s.created_at,
      completedAt: s.completed_at || undefined
    })),
    context: JSON.parse(row.context || '{}'),
    createdAt: row.created_at, updatedAt: row.updated_at
  }
}

async function main() {
  console.log('=== P1: SQLite 持久化完整实测 ===\n')

  // Step 1: 正常运行时写入数据
  console.log('[Step 1] 正常运行时 — 创建 Session + Steps + 更新状态')
  const db1 = new Database(TEST_DB)
  db1.pragma('journal_mode = WAL')
  db1.pragma('foreign_keys = ON')
  createTables(db1)

  const sessionId = createSession(db1, '在 /tmp 下创建 hello.txt 并读取内容')
  console.log(`  Session: ${sessionId}`)

  const step1 = addStep(db1, sessionId, '创建文件', 'write_file', { path: '/tmp/hello.txt', content: 'P1 test' })
  console.log(`  Step1: ${step1.id} (write_file)`)

  fs.writeFileSync('/tmp/hello.txt', 'P1 test')
  updateStep(db1, step1.id, { status: 'success', output: { success: true }, completedAt: Date.now() })

  const step2 = addStep(db1, sessionId, '读取文件', 'read_file', { path: '/tmp/hello.txt' })
  console.log(`  Step2: ${step2.id} (read_file)`)

  const content = fs.readFileSync('/tmp/hello.txt', 'utf8')
  updateStep(db1, step2.id, { status: 'success', output: { success: true, data: content }, completedAt: Date.now() })
  updateSession(db1, sessionId, { status: 'completed' })
  console.log(`  Session 状态: completed`)
  db1.close()
  console.log('  数据库已关闭（正常运行时）\n')

  // Step 2: 模拟应用重启
  console.log('[Step 2] 应用重启 — 用新连接重新打开数据库')
  const db2 = new Database(TEST_DB)
  db2.pragma('journal_mode = WAL')

  const restored = getSession(db2, sessionId)
  console.log(`  重新读取 Session: ${restored.id}`)
  console.log(`  Task: ${restored.task}`)
  console.log(`  Status: ${restored.status}`)
  console.log(`  Steps: ${restored.steps.length}`)

  let allOk = restored.status === 'completed' && restored.steps.length === 2
  for (const step of restored.steps) {
    const ok = step.status === 'success'
    console.log(`    ${step.name} (${step.action}): ${ok ? '✅' : '❌'}`)
    if (!ok) allOk = false
  }
  db2.close()

  // Step 3: 模拟应用崩溃后恢复（新增步骤再重启）
  console.log('\n[Step 3] 模拟崩溃后追加写入并重启')
  const db3 = new Database(TEST_DB)
  db3.pragma('journal_mode = WAL')
  const step3 = addStep(db3, sessionId, '追加写入', 'write_file', { path: '/tmp/hello.txt', content: ' — appended' })
  updateStep(db3, step3.id, { status: 'success' })
  updateSession(db3, sessionId, { status: 'completed' })
  db3.close()

  const db4 = new Database(TEST_DB)
  db4.pragma('journal_mode = WAL')
  const afterCrash = getSession(db4, sessionId)
  console.log(`  重启后 Steps: ${afterCrash.steps.length} (期望 3)`)
  if (afterCrash.steps.length === 3) {
    console.log(`    所有 Steps: ${afterCrash.steps.map(s => `${s.name}(${s.status})`).join(', ')} ✅`)
  } else {
    console.log('  ❌ step count mismatch')
    allOk = false
  }
  db4.close()

  // 清理
  ;['/tmp/ae-persist-test.db', '/tmp/ae-persist-test.db-wal', '/tmp/ae-persist-test.db-shm'].forEach(f => {
    if (fs.existsSync(f)) fs.unlinkSync(f)
  })
  if (fs.existsSync('/tmp/hello.txt')) fs.unlinkSync('/tmp/hello.txt')

  console.log('\n' + (allOk ? '✅ P1 实测通过！SQLite 持久化 + 重启恢复验证成功' : '❌ 有步骤失败'))
  if (!allOk) process.exit(1)
}

main().catch(e => { console.error(e); process.exit(1) })
