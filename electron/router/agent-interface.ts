import { Session, Step } from '../../packages/agent-engine-core/src/types'

/**
 * 专家 Agent 接口
 * 每个 Agent 负责特定类型的任务
 */
export interface ExpertAgent {
  /** Agent 名称 */
  name: string
  /** 擅长处理的任务类型 */
  taskTypes: string[]
  /** 执行任务 */
  execute(session: Session): Promise<void>
  /** 取消任务 */
  cancel(sessionId: string): void
  /** 获取任务拆解时的额外提示（注入到 prompt） */
  getDecomposeHint(task: string): string
}

/**
 * Router 分析结果
 */
export interface RouteResult {
  agent: ExpertAgent
  taskType: string
  confidence: number
  reason: string
}
