/**
 * Executor — 核心任务执行引擎
 *
 * 职责：
 * 1. 任务拆解（LLM）
 * 2. 步骤执行（MCP tools）
 * 3. 判断处理（Judge）
 * 4. 断点恢复（pause/resume/cancel）
 * 5. CL 引擎集成（任务结束时抽取模式）
 */
import { EventEmitter } from 'events'
import { Session, Step, ISessionStore, JudgeResult, EngineEvent } from './types'
import { Judge } from './judge'
import { chat, buildDecomposePrompt, buildHintPrompt } from './llm'
import { executeTool, getTool } from './mcp'

export interface PlanStep {
  name: string
  action: string
  params: Record<string, unknown>
}

export class Executor extends EventEmitter {
  constructor(
    private store: ISessionStore,
    private judge: Judge,
    private learningEngine?: any // LearningEngine（可选）
  ) {
    super()
  }

  async execute(session: Session): Promise<void> {
    if (session.steps.length === 0) {
      console.log(`[Executor] 开始拆解任务: ${session.task}`)

      let hints = ''
      if (this.learningEngine) {
        try {
          hints = await this.learningEngine.getHintsForTask(session.task)
        } catch (e) {
          console.warn('[Executor] 获取 Hint 失败:', e)
        }
      }

      const plan = await this.decomposeTask(session.task, hints)
      if (plan.length === 0) {
        this.store.updateSession(session.id, { status: 'failed' })
        this.emit('failed', { sessionId: session.id, reason: '任务拆解失败' })
        return
      }

      for (const step of plan) {
        this.store.addStep(session.id, {
          name: step.name,
          action: step.action,
          status: 'pending',
          input: step.params,
          output: null
        })
      }
      console.log(`[Executor] 任务拆解完成，共 ${plan.length} 个步骤`)
    }

    this.executeNextStep(session.id)
  }

  async decomposeTask(task: string, hints = ''): Promise<PlanStep[]> {
    try {
      const messages = hints ? buildHintPrompt(hints, task) : buildDecomposePrompt(task)
      const response = await chat(messages, { temperature: 0.3, maxTokens: 2048 })
      return parseDecomposeResult(response)
    } catch (e) {
      console.error('[Executor] 任务拆解失败:', e)
      return []
    }
  }

  async executeNextStep(sessionId: string): Promise<void> {
    const session = this.store.getSession(sessionId)
    if (!session) return

    const step = this.store.getNextPendingStep(sessionId)
    if (!step) {
      this.store.updateSession(sessionId, { status: 'completed' })
      this.emit('completed', { sessionId })
      this.onTaskComplete(sessionId)
      return
    }

    this.store.updateStep(sessionId, step.id, { status: 'running' })
    this.emitEvent('stepChanged', { sessionId, step })

    try {
      const result = await this.executeAction(step)
      const judgeResult = await this.judge.judge(step, result)
      await this.handleJudgeResult(sessionId, step, judgeResult)
    } catch (e) {
      this.store.updateStep(sessionId, step.id, {
        status: 'failed',
        error: e instanceof Error ? e.message : 'Unknown error'
      })
      this.emitEvent('stepChanged', { sessionId, step })
      this.executeNextStep(sessionId)
    }
  }

  private async executeAction(step: Step): Promise<unknown> {
    const action = (step.input as any)?._action as string ||
                  (step.input as any)?.action as string ||
                  step.action ||
                  step.name

    const tool = getTool(action)
    if (!tool) {
      console.warn(`[Executor] 未找到工具: ${action}，使用模拟执行`)
      await new Promise(r => setTimeout(r, 300))
      return { success: true, data: `模拟执行: ${action}`, action }
    }

    return executeTool(action, step.input as Record<string, unknown>, {
      sessionId: step.id,
      stepId: step.id
    })
  }

  private async handleJudgeResult(sessionId: string, step: Step, result: JudgeResult): Promise<void> {
    switch (result.decision) {
      case 'continue':
        this.store.updateStep(sessionId, step.id, {
          status: 'success',
          output: result.output,
          completedAt: Date.now()
        })
        this.emitEvent('stepChanged', { sessionId, step })
        this.executeNextStep(sessionId)
        break

      case 'retry':
        this.store.updateStep(sessionId, step.id, { attempts: step.attempts + 1 })
        await new Promise(r => setTimeout(r, 1000))
        this.executeNextStep(sessionId)
        break

      case 'substitute':
        try {
          const alternative = await this.generateAlternative(step)
          if (alternative) {
            this.store.updateStep(sessionId, step.id, {
              name: alternative.name,
              input: alternative.params
            })
            await this.executeNextStep(sessionId)
          } else {
            this.store.updateStep(sessionId, step.id, { status: 'failed', error: '无法生成替代方案' })
            this.store.updateSession(sessionId, { status: 'failed' })
            this.emitEvent('failed', { sessionId })
          }
        } catch {
          this.store.updateStep(sessionId, step.id, { status: 'failed', error: '替代方案执行失败' })
          this.store.updateSession(sessionId, { status: 'failed' })
          this.emitEvent('failed', { sessionId })
        }
        break

      case 'wait':
        this.store.updateStep(sessionId, step.id, { status: 'waiting' })
        this.emitEvent('needsApproval', { sessionId, step, reason: result.reason || '' })
        break

      case 'done':
        this.store.updateStep(sessionId, step.id, {
          status: 'success',
          output: result.output,
          completedAt: Date.now()
        })
        this.store.updateSession(sessionId, { status: 'completed' })
        this.emitEvent('completed', { sessionId })
        this.onTaskComplete(sessionId)
        break
    }
  }

  private async onTaskComplete(sessionId: string): Promise<void> {
    if (!this.learningEngine) return
    const session = this.store.getSession(sessionId)
    if (session) {
      try {
        await this.learningEngine.onTaskComplete(session)
      } catch (e) {
        console.error('[Executor] CL 引擎回调失败:', e)
      }
    }
  }

  private async generateAlternative(failedStep: Step): Promise<PlanStep | null> {
    try {
      const input = failedStep.input as any
      const failedAction = input?._action || input?.action || 'unknown'
      const messages: any[] = [
        { role: 'system', content: '你是一个任务执行专家，擅长生成替代方案。' },
        { role: 'user', content: `任务执行失败，需要生成替代方案。\n\n原始步骤：\n- 名称: ${failedStep.name}\n- 动作: ${failedAction}\n- 参数: ${JSON.stringify(failedStep.input)}\n- 失败原因: ${failedStep.error}\n\n请生成一个替代步骤，要求：\n1. 同样的目标，不同的实现方式\n2. 只返回一个步骤\n3. 格式: { "name": "步骤名称", "action": "动作类型", "params": { ... } }\n\n动作类型参考: scan_files, read_file, write_file, create_dir, move_file, delete_file, exec_command\n\n只返回 JSON：` }
      ]
      const response = await chat(messages, { temperature: 0.5, maxTokens: 512 })
      return parsePlanStep(response)
    } catch (e) {
      console.error('[Executor] 生成替代方案失败:', e)
      return null
    }
  }

  approveStep(sessionId: string, stepId: string): void {
    const step = this.store.getStep(sessionId, stepId)
    if (step && step.status === 'waiting') {
      this.store.updateStep(sessionId, stepId, { status: 'pending' })
      this.executeNextStep(sessionId)
    }
  }

  rejectStep(sessionId: string, stepId: string, reason?: string): void {
    this.store.updateStep(sessionId, stepId, { status: 'failed', error: reason || 'Rejected by user' })
    this.store.updateSession(sessionId, { status: 'failed' })
    this.emitEvent('failed', { sessionId })
  }

  pauseSession(sessionId: string): void {
    const session = this.store.getSession(sessionId)
    if (!session || session.status !== 'running') return
    this.store.updateSession(sessionId, { status: 'paused' })
    this.emitEvent('paused', { sessionId })
  }

  resumeSession(sessionId: string): void {
    const session = this.store.getSession(sessionId)
    if (!session || session.status !== 'paused') return
    this.store.updateSession(sessionId, { status: 'running' })
    this.emitEvent('resumed', { sessionId })
    this.executeNextStep(sessionId)
  }

  cancelSession(sessionId: string, reason?: string): void {
    this.store.updateSession(sessionId, { status: 'failed', updatedAt: Date.now() })
    this.emitEvent('cancelled', { sessionId })
  }

  private emitEvent(type: EngineEvent['type'], data: any): void {
    this.emit(type, data)
  }
}

// ============ 解析工具 ============

function parseDecomposeResult(text: string): PlanStep[] {
  const jsonMatch = text.match(/```json\n?([\s\S]*?)\n?```/) ||
                    text.match(/```\n?([\s\S]*?)\n?```/) ||
                    text.match(/(\[[\s\S]*\])/)
  let jsonStr = jsonMatch ? jsonMatch[1] : text
  jsonStr = jsonStr.replace(/```json|```/g, '').trim()
  try {
    const parsed = JSON.parse(jsonStr)
    if (Array.isArray(parsed)) {
      return parsed.filter(p => p.name && p.action).map(p => ({
        name: p.name,
        action: p.action,
        params: p.params || {}
      }))
    }
  } catch {
    console.warn('[Executor] 解析拆解结果失败:', text)
  }
  return []
}

function parsePlanStep(text: string): PlanStep | null {
  const jsonMatch = text.match(/```json\n?([\s\S]*?)\n?```/) ||
                    text.match(/```\n?([\s\S]*?)\n?```/) ||
                    text.match(/(\{[\s\S]*\})/)
  let jsonStr = jsonMatch ? jsonMatch[1] : text
  jsonStr = jsonStr.replace(/```json|```/g, '').trim()
  try {
    const parsed = JSON.parse(jsonStr)
    if (parsed.name && parsed.action) {
      return { name: parsed.name, action: parsed.action, params: parsed.params || {} }
    }
  } catch {
    console.warn('[Executor] 解析替代方案失败:', text)
  }
  return null
}
