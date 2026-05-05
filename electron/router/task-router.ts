import { Session } from '../../packages/agent-engine-core/src/types'
import { ISessionStore } from '../session-store'
import { RouteResult, ExpertAgent } from './agent-interface'
import { chat } from '../../packages/agent-engine-core/src/llm'
import { Message } from '../../packages/agent-engine-core/src/types'

const TASK_TYPE_KEYWORDS: Record<string, string[]> = {
  debug: ['调试', 'debug', '报错', 'error', '崩溃', 'crash', 'bug', '修复', '问题'],
  'code-review': ['review', '审查', 'review code', '检查代码', 'lint'],
  build: ['build', '编译', '构建', '打包', 'deploy', '部署', 'release'],
  testing: ['test', '测试', '单元测试', 'e2e', 'coverage'],
  install: ['install', '安装', 'npm', 'yarn', 'pnpm', 'dependency', '依赖'],
  'file-management': ['file', '文件', 'read', 'write', 'scan', 'move', 'copy', 'delete'],
  general: []
}

function inferTaskType(task: string, steps?: Array<{ action: string }>): string {
  const lower = task.toLowerCase()
  for (const [type, keywords] of Object.entries(TASK_TYPE_KEYWORDS)) {
    if (type === 'general') continue
    for (const kw of keywords) {
      if (lower.includes(kw)) return type
    }
  }
  if (steps && steps.length > 0) {
    const actions = steps.map(s => s.action.toLowerCase())
    if (actions.some(a => a.includes('exec') && (a.includes('npm') || a.includes('yarn') || a.includes('build')))) return 'build'
    if (actions.some(a => a.includes('test'))) return 'testing'
    if (actions.some(a => a.includes('scan') || a.includes('read'))) return 'file-management'
  }
  return 'general'
}

// ======================
// Agent 实现
// ======================

class GeneralAgent implements ExpertAgent {
  name = 'general-agent'
  taskTypes = ['general', 'debug', 'build', 'testing', 'file-management']
  private executors = new Map<string, () => void>()
  execute(): Promise<void> { return Promise.resolve() }
  cancel(sessionId: string): void {
    const fn = this.executors.get(sessionId)
    if (fn) { fn(); this.executors.delete(sessionId) }
  }
  getDecomposeHint(): string { return '' }
}

class DebugAgent implements ExpertAgent {
  name = 'debug-agent'
  taskTypes = ['debug']
  private executors = new Map<string, () => void>()
  execute(): Promise<void> { return Promise.resolve() }
  cancel(sessionId: string): void {
    const fn = this.executors.get(sessionId)
    if (fn) { fn(); this.executors.delete(sessionId) }
  }
  getDecomposeHint(): string {
    return '你是一个资深调试专家。分析问题时优先：1) 检查错误堆栈和返回值 2) 定位最近变动的代码 3) 最小化复现环境。不要修改与 bug 无关的代码。'
  }
}

class BuildAgent implements ExpertAgent {
  name = 'build-agent'
  taskTypes = ['build', 'install']
  private executors = new Map<string, () => void>()
  execute(): Promise<void> { return Promise.resolve() }
  cancel(sessionId: string): void {
    const fn = this.executors.get(sessionId)
    if (fn) { fn(); this.executors.delete(sessionId) }
  }
  getDecomposeHint(): string {
    return '你是一个构建专家。拆解步骤时优先：1) 检查依赖是否完整 2) 使用官方 build 命令 3) 验证编译产物完整性 4) 确认可以回滚。涉及依赖安装时优先用 --save-dev 或 --saveexact。'
  }
}

class TestingAgent implements ExpertAgent {
  name = 'testing-agent'
  taskTypes = ['testing']
  private executors = new Map<string, () => void>()
  execute(): Promise<void> { return Promise.resolve() }
  cancel(sessionId: string): void {
    const fn = this.executors.get(sessionId)
    if (fn) { fn(); this.executors.delete(sessionId) }
  }
  getDecomposeHint(): string {
    return '你是一个测试专家。拆解步骤时：1) 先验证测试环境可用 2) 每个测试用例先写期望结果 3) 优先覆盖边界条件和错误分支 4) 保持测试独立不相互依赖。'
  }
}

class CodeReviewAgent implements ExpertAgent {
  name = 'code-review-agent'
  taskTypes = ['code-review']
  private executors = new Map<string, () => void>()
  execute(): Promise<void> { return Promise.resolve() }
  cancel(sessionId: string): void {
    const fn = this.executors.get(sessionId)
    if (fn) { fn(); this.executors.delete(sessionId) }
  }
  getDecomposeHint(): string {
    return '你是一个代码审查专家。审查时：1) 检查代码风格和可读性 2) 发现潜在 bug 和安全问题 3) 评估是否有更简洁的实现方式 4) 检查是否有重复代码。不要修改代码，只报告问题。'
  }
}

class FileAgent implements ExpertAgent {
  name = 'file-agent'
  taskTypes = ['file-management']
  private executors = new Map<string, () => void>()
  execute(): Promise<void> { return Promise.resolve() }
  cancel(sessionId: string): void {
    const fn = this.executors.get(sessionId)
    if (fn) { fn(); this.executors.delete(sessionId) }
  }
  getDecomposeHint(): string {
    return '你是一个文件管理专家。操作前先确认：1) 目标路径正确且有权限 2) 备份重要文件 3) 批量操作前先dry-run确认影响范围 4) 优先用 move 而非 copy+delete。'
  }
}

// ======================
// Router
// ======================

export class TaskRouter {
  private sessionManager: ISessionStore
  private agents = new Map<string, ExpertAgent>()

  constructor(sessionManager: ISessionStore) {
    this.sessionManager = sessionManager
    // 注册内置 Agent（优先级：专业 Agent > GeneralAgent）
    this.registerAgent(new GeneralAgent())
    this.registerAgent(new DebugAgent())
    this.registerAgent(new BuildAgent())
    this.registerAgent(new TestingAgent())
    this.registerAgent(new CodeReviewAgent())
    this.registerAgent(new FileAgent())
  }

  registerAgent(agent: ExpertAgent): void {
    this.agents.set(agent.name, agent)
  }

  async route(session: Session): Promise<RouteResult> {
    const task = session.task
    const taskType = await this.analyzeTaskType(task, session.steps.length > 0 ? session.steps : undefined)
    const agent = this.findBestAgent(taskType)
    return {
      agent,
      taskType,
      confidence: taskType === 'general' ? 0.5 : 0.85,
      reason: `任务类型 "${taskType}" 匹配 ${agent.name}`
    }
  }

  /** 将 Agent 的专业提示注入到任务 prompt */
  enrichPrompt(session: Session): string {
    // 通过 route 获取最佳 Agent
    // 同步方法直接返回 session.task + hint
    const type = inferTaskType(session.task)
    const agent = this.findBestAgent(type)
    const hint = agent.getDecomposeHint(session.task)
    return hint ? `${session.task}\n\n[专家提示] ${hint}` : session.task
  }

  private async analyzeTaskType(task: string, steps?: Array<{ action: string }>): Promise<string> {
    const quickType = inferTaskType(task, steps)
    if (quickType !== 'general') return quickType
    try {
      const messages: Message[] = [
        { role: 'system', content: '分析用户任务，返回任务类型。选项：debug, build, testing, install, file-management, code-review, general。直接返回类型名称。例如：debug' },
        { role: 'user', content: task }
      ]
      const response = await chat(messages, { temperature: 0, maxTokens: 20 })
      const type = response.trim().toLowerCase().replace(/[^a-z-]/g, '')
      if (Object.keys(TASK_TYPE_KEYWORDS).includes(type)) return type
    } catch { /* LLM 失败，走规则 */ }
    return 'general'
  }

  private findBestAgent(taskType: string): ExpertAgent {
    for (const agent of this.agents.values()) {
      if (agent.taskTypes.includes(taskType)) return agent
    }
    return this.agents.get('general-agent')!
  }

  listAgents(): ExpertAgent[] {
    return Array.from(this.agents.values())
  }
}
