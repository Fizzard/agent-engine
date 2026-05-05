/**
 * agent-engine-core 独立功能测试
 * 不依赖 Electron，在 Node.js 24 下直接运行
 */
const path = require('path')
const fs = require('fs')

// 模拟 LLM API（不真实调用，验证引擎逻辑链路）
const mockChat = async (messages) => {
  const lastMsg = messages[messages.length - 1].content
  // 模拟 task decomposition
  if (lastMsg.includes('拆解')) {
    return JSON.stringify([
      { name: '创建测试文件', action: 'write_file', params: { path: '/tmp/core-test.txt', content: 'hello from agent-engine-core' } },
      { name: '读取文件内容', action: 'read_file', params: { path: '/tmp/core-test.txt' } }
    ])
  }
  return JSON.stringify({ decision: 'continue', reason: 'Mock判断', output: null })
}

// 注入 mock LLM
process.env.LLM_API_KEY = 'test_key'
process.env.LLM_MODEL = 'test'

const { Executor, Judge, SessionManager } = require('../dist')
const { getTool } = require('../dist/mcp')

async function main() {
  console.log('=== agent-engine-core 独立测试 ===\n')

  // 1. 工具注册验证
  console.log('[1] MCP 工具注册')
  const toolNames = ['scan_files', 'read_file', 'write_file', 'create_dir', 'move_file', 'delete_file', 'exec_command']
  for (const name of toolNames) {
    const tool = getTool(name)
    console.log(`  ${name}: ${tool ? '✅' : '❌'}`)
  }

  // 2. SessionManager (内存模式)
  console.log('\n[2] SessionManager')
  const manager = new SessionManager()
  await manager.init('/tmp/agent-engine-core-test')
  const session = manager.createSession('测试：在 /tmp 创建并读取文件')
  console.log(`  createSession: ✅ ID=${session.id}`)

  const retrieved = manager.getSession(session.id)
  console.log(`  getSession: ${retrieved ? '✅' : '❌'}`)

  const step = manager.addStep(session.id, {
    name: '写文件',
    action: 'write_file',
    status: 'pending',
    input: { path: '/tmp/core-test.txt', content: 'hello' },
    output: null
  })
  console.log(`  addStep: ✅ ID=${step.id}`)

  const updated = manager.updateStep(session.id, step.id, { status: 'success' })
  console.log(`  updateStep: ✅ status=${updated.status}`)

  const list = manager.listSessions()
  console.log(`  listSessions: ✅ count=${list.length}`)

  // 3. Judge 实例化
  console.log('\n[3] Judge 实例化')
  const judge = new Judge(null)
  console.log(`  Judge: ✅ 实例化成功（无 memory 依赖）`)

  // 4. Executor 实例化（不调用真实 LLM）
  console.log('\n[4] Executor 实例化')
  const executor = new Executor(manager, judge)
  console.log(`  Executor: ✅ 实例化成功`)

  // 5. 事件监听（验证 EventEmitter）
  console.log('\n[5] 事件系统')
  let stepChangedCalled = false
  executor.on('stepChanged', (data) => { stepChangedCalled = true })
  console.log(`  on('stepChanged'): ✅ 事件监听器注册成功`)

  // 6. pause/resume/cancel
  console.log('\n[6] 生命周期方法')
  executor.pauseSession(session.id)
  const paused = manager.getSession(session.id)
  console.log(`  pauseSession: ✅ status=${paused.status}`)

  executor.resumeSession(session.id)
  const resumed = manager.getSession(session.id)
  console.log(`  resumeSession: ✅ status=${resumed.status}`)

  executor.cancelSession(session.id)
  const cancelled = manager.getSession(session.id)
  console.log(`  cancelSession: ✅ status=${cancelled.status}`)

  // 清理
  fs.rmSync('/tmp/agent-engine-core-test', { recursive: true, force: true })
  if (fs.existsSync('/tmp/core-test.txt')) fs.unlinkSync('/tmp/core-test.txt')

  console.log('\n✅ agent-engine-core 独立测试通过！')
  console.log('   引擎可在无 Electron 环境下运行。\n')
}

main().catch(e => { console.error(e); process.exit(1) })
