/**
 * Session Reviewer — Session → 结构化记录
 */
import { Session } from '../types'

export interface SessionRecord {
  sessionId: string
  task: string
  taskType: string
  steps: any[]
  toolSequence: string[]
  contextSnapshot: Record<string, unknown>
  success: boolean
  duration: number
  createdAt: number
}

export function extractSessionRecord(session: Session): SessionRecord {
  const toolSequence = session.steps.map(s => s.action).filter(Boolean)
  const taskType = inferTaskType(toolSequence, session.task)
  const lastStep = session.steps[session.steps.length - 1]
  const duration = lastStep?.completedAt ? lastStep.completedAt - session.createdAt : 0
  return {
    sessionId: session.id,
    task: session.task,
    taskType,
    steps: session.steps,
    toolSequence,
    contextSnapshot: { ...session.context },
    success: session.status === 'completed',
    duration,
    createdAt: session.createdAt
  }
}

function inferTaskType(toolSequence: string[], task: string): string {
  const t = task.toLowerCase()
  if (/\b(debug|调试|报错|错误|exception|crash|崩溃)\b/.test(t)) return 'debug'
  if (/\b(review|评审|检查|代码审查)\b/.test(t)) return 'code-review'
  if (/\b(test|测试)\b/.test(t)) return 'testing'
  if (/\b(build|编译|构建|打包)\b/.test(t)) return 'build'
  if (/\b(deploy|部署|发布)\b/.test(t)) return 'deploy'
  if (/\b(install|安装)\b/.test(t)) return 'install'
  if (/\b(file|文件)\b/.test(t)) return 'file-management'
  const hasExec = toolSequence.includes('exec_command')
  const hasWrite = toolSequence.includes('write_file')
  const hasScan = toolSequence.includes('scan_files')
  if (hasExec) return 'code-execution'
  if (hasWrite) return 'code-edit'
  if (hasScan) return 'file-scan'
  return 'general'
}
