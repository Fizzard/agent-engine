/**
 * Judge — 两层判断（规则 + LLM）
 *
 * 判断规则可配置，默认值内嵌，也可外部传入。
 * 不依赖 Electron，可独立运行。
 */
import { Step, JudgeResult, JudgeDecision } from './types'
import { chat, buildJudgePrompt, parseJudgeResult, getModel, getApiKey } from './llm'

export interface JudgeConfig {
  batchThreshold: number
  maxRetries: number
  systemPaths: string[]
  irreversibleActions: string[]
  model?: string
  temperature?: number
  maxTokens?: number
  timeoutMs?: number
}

const DEFAULT_CONFIG: JudgeConfig = {
  batchThreshold: 5,
  maxRetries: 3,
  systemPaths: [
    '/System', '/Library', '/Windows/System32',
    'C:\\Windows', 'C:\\Program Files', 'C:\\Program Files (x86)'
  ],
  irreversibleActions: ['delete', 'remove', 'move', 'rm', 'rmdir', 'delete_file', 'move_file'],
}

function requiresDeterministicApproval(step: Step, output: unknown, config: JudgeConfig): { approved: boolean; reason?: string } {
  const input = step.input as Record<string, unknown> | undefined
  const action = (input?._action as string) || (input?.action as string) || ''

  if (config.irreversibleActions.includes(action)) {
    return { approved: false, reason: `检测到不可逆操作: ${action}，需要人类审核` }
  }

  const checkPath = (p: string | undefined) => {
    if (!p) return false
    const lower = p.toLowerCase()
    return config.systemPaths.some(sp => lower.includes(sp.toLowerCase()))
  }

  if (checkPath(input?.path as string) || checkPath(input?.from as string) || checkPath(input?.to as string)) {
    return { approved: false, reason: '检测到系统路径操作，需要人类审核' }
  }

  const outputData = output as { success?: boolean; data?: { count?: number }; count?: number }
  const fileCount = outputData?.data?.count || outputData?.count || 0
  if (fileCount > config.batchThreshold) {
    return { approved: false, reason: `检测到批量操作 (${fileCount} 个文件)，需要人类审核` }
  }

  return { approved: true }
}

export class Judge {
  constructor(
    private memory: any, // Memory store（可选，兼容旧接口）
    private config: Partial<JudgeConfig> = {}
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config }
  }

  async judge(step: Step, output: unknown): Promise<JudgeResult> {
    const cfg = this.config as JudgeConfig

    // 第一层：确定性规则
    const deterministic = requiresDeterministicApproval(step, output, cfg)
    if (!deterministic.approved) {
      return { decision: 'wait', reason: deterministic.reason }
    }

    // 第二层：LLM 判断
    try {
      const input = step.input as Record<string, unknown>
      const action = (input?._action as string) || (input?.action as string) || step.name

      const messages = buildJudgePrompt(step.name, action, step.input, output, step.attempts)
      const response = await chat(messages, {
        temperature: cfg.temperature ?? 0.7,
        maxTokens: cfg.maxTokens ?? 2048,
        model: cfg.model
      })

      const result = parseJudgeResult(response)
      const validDecisions: JudgeDecision[] = ['continue', 'retry', 'substitute', 'wait', 'done']
      if (!validDecisions.includes(result.decision)) {
        return { decision: 'continue', reason: result.reason || '判断结果无效，默认继续' }
      }

      if (result.decision === 'retry' && step.attempts >= cfg.maxRetries) {
        return { decision: 'wait', reason: `连续重试 ${step.attempts} 次仍失败，建议人工介入` }
      }

      return { decision: result.decision, reason: result.reason, output: result.output }
    } catch (e) {
      console.error('[Judge] LLM 判断失败:', e)
      return { decision: 'continue', reason: '判断服务异常，默认继续' }
    }
  }
}
