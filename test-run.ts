/**
 * agent-engine 真实任务测试脚本
 * 直接调用核心引擎，不走 Electron UI
 */
import { SessionManager } from './electron/session'
import { Executor } from './electron/executor'
import { Judge } from './electron/judge'
import { Memory } from './electron/memory'
import { LearningEngine } from './electron/learning/learning-engine'
import { chat } from './electron/llm'

async function main() {
  console.log('=== agent-engine 真实任务测试 ===\n')

  // 初始化核心组件
  const memory = new Memory()
  await memory.init()

  const sessionManager = new SessionManager()
  await sessionManager.init('/tmp/agent-engine-test')

  const judge = new Judge(memory)

  const learningEngine = new LearningEngine()
  await learningEngine.init()

  const executor = new Executor(sessionManager, judge, memory, learningEngine)

  // 监听事件
  executor.on('stepChanged', ({ sessionId, step }) => {
    console.log(`[事件] stepChanged — ${step.name} (${step.status})`)
  })
  executor.on('completed', ({ sessionId }) => {
    console.log(`[事件] 任务完成: ${sessionId}`)
    showSession(sessionId)
    process.exit(0)
  })
  executor.on('failed', ({ sessionId, reason }) => {
    console.log(`[事件] 任务失败: ${sessionId} — ${reason}`)
    showSession(sessionId)
    process.exit(1)
  })
  executor.on('needsApproval', ({ sessionId, step, reason }) => {
    console.log(`[事件] 需要审核: ${step.name} — ${reason}`)
    // 自动通过（测试用）
    executor.approveStep(sessionId, step.id)
  })

  // 创建一个简单任务
  const task = '在 /tmp 目录下创建一个测试文件，写入 "hello from agent-engine"，然后读取内容'
  console.log(`[任务] ${task}\n`)

  const session = sessionManager.createSession(task)
  console.log(`[Session] ${session.id} 已创建\n`)

  // 执行
  executor.execute(session)

  // 保持进程
  setTimeout(() => {
    console.log('\n[超时退出]')
    process.exit(0)
  }, 60000)
}

function showSession(sessionId: string) {
  const session = sessionManager.getSession(sessionId)
  if (!session) return
  console.log('\n=== Session 详情 ===')
  console.log(`任务: ${session.task}`)
  console.log(`状态: ${session.status}`)
  console.log('步骤:')
  for (const step of session.steps) {
    console.log(`  - ${step.name} (${step.action}) [${step.status}] ${step.error ? '❌ ' + step.error : ''}`)
    if (step.output) console.log(`    输出: ${JSON.stringify(step.output).slice(0, 200)}`)
  }
}

main().catch(console.error)
