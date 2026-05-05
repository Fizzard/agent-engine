/**
 * E2E 完整测试 — AgentEngine 核心流程
 *
 * 测试完整路径：Session 创建 → LLM 任务拆解 → MCP 执行 → Judge 判断 → SQLite 持久化
 *
 * 运行: node e2e-test.js
 * 环境变量:
 *   LLM_API_KEY=your_api_key
 *   LLM_MODEL=MiniMax-M2.7
 *   LLM_BASE_URL=https://api.minimax.chat/v1
 */
const Database = require('better-sqlite3')
const fs = require('fs')
const path = require('path')
const os = require('os')

// ============ 模拟 core 包的部分功能（避免 native module 依赖 Electron） ============

// 简化版 Session / Step
function createSession(task) {
  const now = Date.now()
  return {
    id: `sess_${now.toString(36)}`,
    task,
    status: 'running',
    steps: [],
    context: {},
    createdAt: now,
    updatedAt: now
  }
}

function addStep(session, name, action, params) {
  const now = Date.now()
  const step = {
    id: `step_${now.toString(36)}`,
    name,
    action,
    params,
    status: 'pending',
    attempts: 0,
    createdAt: now
  }
  session.steps.push(step)
  return step
}

// ============ 核心 MCP 工具 ============
const tools = {
  write_file: async ({ path: filePath, content }) => {
    if (!filePath || typeof content !== 'string') return { success: false, error: '缺少参数' }
    await fs.promises.writeFile(filePath, content, 'utf8')
    return { success: true, data: `文件已写入: ${filePath}` }
  },
  read_file: async ({ path: filePath }) => {
    if (!filePath) return { success: false, error: '缺少 path 参数' }
    const content = await fs.promises.readFile(filePath, 'utf8')
    return { success: true, data: content }
  },
  exec_command: async ({ command, cwd }) => {
    if (!command) return { success: false, error: '缺少 command 参数' }
    const { execSync } = require('child_process')
    try {
      const result = execSync(command, { cwd: cwd || os.tmpdir(), timeout: 15000, shell: true })
      return { success: true, data: result.toString() }
    } catch (e) {
      return { success: false, error: e.message }
    }
  }
}

async function executeTool(name, params) {
  const handler = tools[name]
  if (!handler) return { success: false, error: `未知工具: ${name}` }
  try {
    return await handler(params)
  } catch (e) {
    return { success: false, error: e.message }
  }
}

// ============ LLM 调用 ============
const API_KEY = process.env.LLM_API_KEY || 'your_api_key_here'
const MODEL = process.env.LLM_MODEL || 'MiniMax-M2.7'
const BASE_URL = process.env.LLM_BASE_URL || 'https://api.minimax.chat/v1'

function parseSteps(text) {
  const match = text.match(/```json\n?([\s\S]*?)\n?```/) || text.match(/(\[[\s\S]*\])/)
  if (!match) return []
  try {
    const parsed = JSON.parse(match[1])
    if (Array.isArray(parsed)) return parsed.filter(p => p.name && p.action)
  } catch {}
  return []
}

async function chat(messages, opts = {}) {
  const https = require('https')
  const body = JSON.stringify({
    model: MODEL,
    messages: messages.map(m => ({ role: m.role, content: m.content })),
    temperature: opts.temperature ?? 0.7,
    max_tokens: opts.maxTokens ?? 1024
  })
  return new Promise((resolve, reject) => {
    const url = new URL(`${BASE_URL}/chat/completions`)
    const req = https.request({
      hostname: url.hostname,
      path: url.pathname,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${API_KEY}` }
    }, res => {
      let data = ''
      res.on('data', c => data += c)
      res.on('end', () => {
        try {
          const json = JSON.parse(data)
          if (json.error) reject(new Error(json.error.message || JSON.stringify(json.error)))
          else resolve(json.choices[0].message.content)
        } catch (e) { reject(new Error('JSON parse failed: ' + data.slice(0, 200))) }
      })
    })
    req.setTimeout(45000, () => { req.destroy(); reject(new Error('timeout')) })
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

// ============ Judge（简化版） ============
function judge(step, result) {
  if (!result.success) return { decision: 'wait', reason: result.error || '执行失败' }
  if (step.action === 'delete_file') return { decision: 'wait', reason: '危险操作需审核' }
  return { decision: 'continue' }
}

// ============ SQLite 持久化 ============
function createTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, task TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'running',
      current_step_id TEXT, context TEXT DEFAULT '{}', created_at INTEGER, updated_at INTEGER
    )
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS steps (
      id TEXT PRIMARY KEY, session_id TEXT NOT NULL, name TEXT NOT NULL, action TEXT NOT NULL,
      status TEXT DEFAULT 'pending', input TEXT DEFAULT '{}', output TEXT, error TEXT,
      attempts INTEGER DEFAULT 0, created_at INTEGER, completed_at INTEGER
    )
  `)
}

function saveSession(db, session) {
  const now = Date.now()
  db.prepare(`
    INSERT OR REPLACE INTO sessions (id, task, status, current_step_id, context, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(session.id, session.task, session.status, session.currentStepId || null,
    JSON.stringify(session.context), session.createdAt, now)
}

function saveStep(db, sessionId, step) {
  const now = Date.now()
  db.prepare(`
    INSERT OR REPLACE INTO steps (id, session_id, name, action, status, input, output, error, attempts, created_at, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(step.id, sessionId, step.name, step.action, step.status,
    JSON.stringify(step.params), step.output || null, step.error || null,
    step.attempts || 0, step.createdAt, step.completedAt || null)
}

// ============ E2E 测试 ============
async function main() {
  const TEST_DIR = path.join(os.tmpdir(), `ae-e2e-${Date.now()}`)
  await fs.promises.mkdir(TEST_DIR, { recursive: true })

  const DB_PATH = path.join(TEST_DIR, 'sessions.db')
  const db = new Database(DB_PATH)
  db.pragma('journal_mode = WAL')
  createTables(db)

  console.log('=== E2E: AgentEngine 完整流程测试 ===\n')

  const session = createSession(`在 ${TEST_DIR} 下创建 hello.txt，写入 "E2E test OK"，然后读取内容并验证`)
  saveSession(db, session)
  console.log(`[Session] ${session.id}: ${session.task}`)

  // Step 1: 任务拆解
  console.log('\n[1] LLM 任务拆解...')
  let response
  try {
    response = await chat([
      { role: 'system', content: '你是一个任务拆解专家。把用户任务拆解为具体步骤，严格返回 JSON 数组格式：`[{ "name": "步骤名", "action": "工具名", "params": { ... } }]`，不要其他内容。工具类型：write_file(path, content), read_file(path), exec_command(command)' },
      { role: 'user', content: `任务：${session.task}\n\n只返回 JSON，不要其他内容。` }
    ], { temperature: 0.3, maxTokens: 1024 })
    console.log('  LLM raw:', response.slice(0, 150).replace(/\n/g, ' '))
  } catch (e) {
    console.log('  ❌ LLM 调用失败:', e.message)
    process.exit(1)
  }

  const steps = parseSteps(response)
  if (steps.length === 0) {
    console.log('  ❌ 无法解析步骤')
    process.exit(1)
  }
  console.log(`  ✅ 拆解出 ${steps.length} 个步骤`)
  steps.forEach((s, i) => console.log(`    ${i + 1}. ${s.name} (${s.action})`))

  // Step 2: 执行每个步骤
  console.log('\n[2] 执行步骤...')
  let allSuccess = true
  for (let i = 0; i < steps.length; i++) {
    const spec = steps[i]
    const step = addStep(session, spec.name, spec.action, spec.params || {})
    saveStep(db, session.id, step)

    process.stdout.write(`  [${i + 1}] ${spec.name} (${spec.action})... `)

    step.status = 'running'
    saveStep(db, session.id, step)

    const result = await executeTool(spec.action, spec.params)

    if (result.success) {
      step.status = 'success'
      step.output = result.data
      step.completedAt = Date.now()
      process.stdout.write(`✅ ${String(result.data).slice(0, 60)}\n`)
    } else {
      step.status = 'failed'
      step.error = result.error
      process.stdout.write(`❌ ${result.error}\n`)
      allSuccess = false
    }
    saveStep(db, session.id, step)

    const j = judge(step, result)
    if (j.decision === 'wait') {
      console.log(`     ⚠️  Judge: ${j.decision} — ${j.reason}`)
    }
  }

  // Step 3: 验证结果
  console.log('\n[3] 验证结果...')
  const verifyFile = path.join(TEST_DIR, 'hello.txt')
  const verifyResult = await executeTool('read_file', { path: verifyFile })

  if (!verifyResult.success) {
    console.log(`  ❌ 文件不存在或读取失败: ${verifyResult.error}`)
    allSuccess = false
  } else if (verifyResult.data.includes('E2E test OK')) {
    console.log(`  ✅ 内容正确: "${verifyResult.data.trim()}"`)
  } else {
    console.log(`  ❌ 内容不匹配: "${verifyResult.data.trim()}"`)
    allSuccess = false
  }

  // Step 4: 重启验证 SQLite 持久化
  console.log('\n[4] 重启验证 SQLite 持久化...')
  const db2 = new Database(DB_PATH)
  const rows = db2.prepare('SELECT * FROM sessions WHERE id = ?').all(session.id)
  const steps2 = db2.prepare('SELECT * FROM steps WHERE session_id = ? ORDER BY created_at ASC').all(session.id)

  if (rows.length === 1) {
    console.log(`  ✅ Session 恢复成功: ${rows[0].task}`)
  } else {
    console.log('  ❌ Session 恢复失败')
    allSuccess = false
  }
  if (steps2.length === steps.length) {
    console.log(`  ✅ Steps 全部持久化: ${steps2.length} 个`)
  } else {
    console.log(`  ❌ Steps 数量不匹配: 期望 ${steps.length}, 实际 ${steps2.length}`)
    allSuccess = false
  }
  db2.close()

  // 清理
  db.close()
  await fs.promises.rm(TEST_DIR, { recursive: true, force: true })

  console.log('\n' + (allSuccess ? '✅ E2E 测试全部通过！' : '❌ 有步骤失败'))
  if (!allSuccess) process.exit(1)
}

main().catch(e => { console.error(e); process.exit(1) })
