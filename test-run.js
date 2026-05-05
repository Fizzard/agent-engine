/**
 * agent-engine 真实任务测试
 */
const path = require('path')
const fs = require('fs')

// 模拟 app.getPath('userData')
const mockUserData = '/tmp/agent-engine-test'

// 先确保 API key 在环境变量里
const apiKey = process.env.LLM_API_KEY || 'sk-cp-QLQzc8DgPv4zsgo6PSnVxL1kOSvB_FyATSzVNprPrDjYW8cyankDHxpWJ--Ci2Zfojog9qs7A95GC7ZySWWvhFDgHk7HnjEtFRXHE5WAtrEtpfrfcKk2EIg'
process.env.LLM_API_KEY = apiKey
process.env.LLM_BASE_URL = 'https://api.minimax.chat/v1'

// 加载编译后的模块
const { SessionManager } = require('./dist-electron/session')
const { Executor } = require('./dist-electron/executor')
const { Judge } = require('./dist-electron/judge')
const { Memory } = require('./dist-electron/memory')
const { LearningEngine } = require('./dist-electron/learning/learning-engine')

async function main() {
  console.log('=== agent-engine 真实任务测试 ===\n')

  // 初始化核心组件
  const memory = new Memory()
  await memory.init()

  const sessionManager = new SessionManager()
  await sessionManager.init(mockUserData)

  const judge = new Judge(memory)

  const learningEngine = new LearningEngine()
  await learningEngine.init()

  const executor = new Executor(sessionManager, judge, memory, learningEngine)

  let completed = false

  // 监听事件
  executor.on('stepChanged', ({ sessionId, step }) => {
    console.log(`[步骤] ${step.name} → ${step.status}${step.error ? ' ❌ ' + step.error : ''}`)
  })
  executor.on('completed', ({ sessionId }) => {
    console.log('\n✅ 任务完成!')
    showSession(sessionId)
    completed = true
  })
  executor.on('failed', ({ sessionId, reason }) => {
    console.log(`\n❌ 任务失败: ${reason}`)
    showSession(sessionId)
    completed = true
  })
  executor.on('needsApproval', ({ sessionId, step, reason }) => {
    console.log(`\n⏸️  需要审核: ${step.name} — ${reason}`)
    executor.approveStep(sessionId, step.id)
  })

  // 真实任务
  const task = '在 /tmp 目录下创建一个文件 hello-agent.txt，写入 "hello from agent-engine"，然后读取内容'
  console.log(`[任务] ${task}\n`)

  const session = sessionManager.createSession(task)
  console.log(`[Session] ${session.id} 创建成功，开始执行...\n`)

  executor.execute(session)

  // 超时 2 分钟
  setTimeout(() => {
    if (!completed) {
      console.log('\n⏰ 超时退出')
      showSession(session.id)
    }
    process.exit(0)
  }, 120000)
}

function showSession(sessionId) {
  const session = sessionManager.getSession(sessionId)
  if (!session) return
  console.log('\n=== Session 详情 ===')
  console.log(`任务: ${session.task}`)
  console.log(`状态: ${session.status}`)
  console.log(`步骤数: ${session.steps.length}`)
  for (const step of session.steps) {
    const err = step.error ? ` ❌ ${step.error}` : ''
    console.log(`  ${step.status === 'success' ? '✅' : step.status === 'failed' ? '❌' : '⏳'} ${step.name} (${step.action})${err}`)
    if (step.output) {
      const out = typeof step.output === 'string' ? step.output : JSON.stringify(step.output)
      console.log(`     输出: ${out.slice(0, 300)}`)
    }
  }
}

main().catch(e => {
  console.error('测试脚本错误:', e)
  process.exit(1)
})