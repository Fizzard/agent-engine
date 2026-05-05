import { useState } from 'react'
import { Step } from '../../packages/agent-engine-core/src/types'

interface ApprovalDialogProps {
  step: Step
  reason: string
  onApprove: () => void
  onReject: (reason?: string) => void
}

export default function ApprovalDialog({ step, reason, onApprove, onReject }: ApprovalDialogProps) {
  const [rejectReason, setRejectReason] = useState('')

  return (
    <div className="dialog-overlay">
      <div className="dialog">
        <h2>⚠️ 需要人类审核</h2>

        <div className="dialog-content">
          <div className="step-info">
            <h3>待审核步骤</h3>
            <p><strong>名称：</strong>{step.name}</p>
            <p><strong>输入：</strong></p>
            <pre>{JSON.stringify(step.input, null, 2)}</pre>
          </div>

          <div className="reason">
            <h3>审核原因</h3>
            <p>{reason}</p>
          </div>
        </div>

        <div className="dialog-actions">
          <button className="approve-btn" onClick={onApprove}>
            ✅ 批准执行
          </button>
          <button className="reject-btn" onClick={() => onReject(rejectReason || '用户拒绝该步骤')}>
            ❌ 拒绝此步骤
          </button>
        </div>

        <div className="reject-reason">
          <label>取消原因（可选）：</label>
          <textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="输入取消原因..."
            rows={2}
          />
        </div>
      </div>
    </div>
  )
}