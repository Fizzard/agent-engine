import { useState } from 'react'
import { Session } from '../../packages/agent-engine-core/src/types'

interface SessionDetailProps {
  session: Session
  onPause?: (sessionId: string) => void
  onResume?: (sessionId: string) => void
  onCancel?: (sessionId: string, reason?: string) => void
}

export default function SessionDetail({ session, onPause, onResume, onCancel }: SessionDetailProps) {
  const [cancelReason, setCancelReason] = useState('')
  const [showCancelInput, setShowCancelInput] = useState(false)

  const statusLabels: Record<Session['status'], string> = {
    running: '执行中',
    paused: '已暂停',
    completed: '已完成',
    failed: '已失败'
  }

  const stepStatusIcons: Record<string, string> = {
    pending: '⏳',
    running: '🔄',
    success: '✅',
    failed: '❌',
    waiting: '⚠️'
  }

  function handlePause() {
    onPause?.(session.id)
  }

  function handleResume() {
    onResume?.(session.id)
  }

  function handleCancel() {
    if (showCancelInput) {
      onCancel?.(session.id, cancelReason || undefined)
      setShowCancelInput(false)
      setCancelReason('')
    } else {
      setShowCancelInput(true)
    }
  }

  const isRunning = session.status === 'running'
  const isPaused = session.status === 'paused'

  return (
    <div className="session-detail">
      <div className="session-header">
        <h2>任务详情</h2>
        <span className={`status-badge ${session.status}`}>
          {statusLabels[session.status]}
        </span>
      </div>

      {/* 操作按钮 */}
      <div className="session-actions">
        {isRunning && onPause && (
          <button className="btn-pause" onClick={handlePause}>⏸ 暂停</button>
        )}
        {isPaused && onResume && (
          <button className="btn-resume" onClick={handleResume}>▶ 继续</button>
        )}
        {(isRunning || isPaused) && onCancel && (
          <>
            {!showCancelInput ? (
              <button className="btn-cancel" onClick={handleCancel}>✖ 取消</button>
            ) : (
              <div className="cancel-input-group">
                <input
                  type="text"
                  placeholder="取消原因（可选）"
                  value={cancelReason}
                  onChange={e => setCancelReason(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleCancel()}
                />
                <button className="btn-confirm-cancel" onClick={handleCancel}>确认</button>
                <button className="btn-goback" onClick={() => setShowCancelInput(false)}>取消</button>
              </div>
            )}
          </>
        )}
      </div>

      <div className="task-description">
        <h3>任务描述</h3>
        <p>{session.task}</p>
      </div>

      <div className="steps-progress">
        <h3>执行进度</h3>
        <div className="progress-bar">
          <div
            className="progress-fill"
            style={{
              width: session.steps.length > 0
                ? `${(session.steps.filter(s => s.status === 'success').length / session.steps.length) * 100}%`
                : '0%'
            }}
          />
        </div>
        <span className="progress-text">
          {session.steps.filter(s => s.status === 'success').length} / {session.steps.length} 步骤完成
        </span>
      </div>

      <div className="steps-list">
        <h3>步骤详情</h3>
        {session.steps.length === 0 ? (
          <p className="empty">暂无步骤（等待分解任务...）</p>
        ) : (
          <ul>
            {session.steps.map((step, index) => (
              <li key={step.id} className={`step-item ${step.status}`}>
                <span className="step-index">{index + 1}</span>
                <span className="step-icon">{stepStatusIcons[step.status] || '❓'}</span>
                <div className="step-info">
                  <span className="step-name">{step.name}</span>
                  {step.status === 'running' && (
                    <span className="step-status">执行中...</span>
                  )}
                  {step.status === 'success' && step.output !== null && step.output !== undefined && (
                    <span className="step-output">
                      {typeof step.output === 'object' ? JSON.stringify(step.output) : String(step.output)}
                    </span>
                  )}
                  {step.status === 'failed' && step.error && (
                    <span className="step-error">{step.error}</span>
                  )}
                  {step.status === 'waiting' && (
                    <span className="step-waiting">等待人类审核...</span>
                  )}
                </div>
                <span className="step-attempts">
                  {step.attempts > 0 && `重试 ${step.attempts} 次`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
