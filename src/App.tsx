import { useState, useEffect } from 'react'
import TaskInput from './components/TaskInput'
import SessionList from './components/SessionList'
import SessionDetail from './components/SessionDetail'
import ApprovalDialog from './components/ApprovalDialog'
import Settings from './components/Settings'
import Onboarding from './components/Onboarding'
import { Session, Step } from '../packages/agent-engine-core/src/types'

interface ApprovalRequest {
  sessionId: string
  step: Step
  reason: string
}

function App() {
  const [sessions, setSessions] = useState<Session[]>([])
  const [selectedSession, setSelectedSession] = useState<Session | null>(null)
  const [approvalRequest, setApprovalRequest] = useState<ApprovalRequest | null>(null)
  const [showSettings, setShowSettings] = useState(false)

  // 首次引导（URL 参数：?onboarding=1）
  if (new URLSearchParams(window.location.search).get('onboarding') === '1') {
    return <Onboarding />
  }

  useEffect(() => {
    loadSessions()
    
    // 监听引擎事件
    const api = (window as any).agentAPI
    
    api.onStepChanged((data: any) => {
      loadSessions()
      if (selectedSession?.id === data.sessionId) {
        loadSession(data.sessionId)
      }
    })

    api.onNeedsApproval((data: any) => {
      setApprovalRequest({
        sessionId: data.sessionId,
        step: data.step,
        reason: data.reason
      })
    })

    api.onCompleted((data: any) => {
      loadSession(data.sessionId)
    })

    api.onFailed((data: any) => {
      loadSession(data.sessionId)
    })

    return () => {
      api.removeAllListeners('agent:stepChanged')
      api.removeAllListeners('agent:needsApproval')
      api.removeAllListeners('agent:completed')
      api.removeAllListeners('agent:failed')
    }
  }, [selectedSession])

  async function loadSessions() {
    const api = (window as any).agentAPI
    const list = await api.listSessions()
    setSessions(list)
  }

  async function loadSession(sessionId: string) {
    const api = (window as any).agentAPI
    const session = await api.getSession(sessionId)
    setSelectedSession(session)
  }

  async function handleCreateTask(task: string) {
    const api = (window as any).agentAPI
    const session = await api.createTask(task)
    await api.execute(session.id)
    loadSessions()
    setSelectedSession(session)
  }

  async function handleApprove() {
    if (!approvalRequest) return
    const api = (window as any).agentAPI
    await api.approve(approvalRequest.sessionId, approvalRequest.step.id)
    setApprovalRequest(null)
    loadSessions()
  }

  async function handleReject(reason?: string) {
    if (!approvalRequest) return
    const api = (window as any).agentAPI
    await api.reject(approvalRequest.sessionId, approvalRequest.step.id, reason)
    setApprovalRequest(null)
    loadSessions()
  }

  return (
    <div className="app">
      <header className="header">
        <h1>🤖 Agent Engine</h1>
        <span className="subtitle">通用任务执行引擎</span>
        <button className="settings-btn" onClick={() => setShowSettings(s => !s)}>
          {showSettings ? '← 返回' : '⚙️ 设置'}
        </button>
      </header>

      <main className="main">
        <aside className="sidebar">
          <TaskInput onSubmit={handleCreateTask} />
          <SessionList 
            sessions={sessions} 
            selectedId={selectedSession?.id}
            onSelect={(id) => loadSession(id)}
          />
        </aside>

        <section className="content">
          {showSettings ? (
            <Settings />
          ) : selectedSession ? (
            <SessionDetail
              session={selectedSession}
              onPause={async (id) => {
                await (window as any).agentAPI.pause(id)
                loadSessions()
                loadSession(id)
              }}
              onResume={async (id) => {
                await (window as any).agentAPI.resume(id)
                loadSessions()
                loadSession(id)
              }}
              onCancel={async (id, reason) => {
                await (window as any).agentAPI.cancel(id, reason)
                loadSessions()
                loadSession(id)
              }}
            />
          ) : (
            <div className="empty-state">
              <p>选择一个任务查看详情</p>
              <p>或在上方输入新任务</p>
            </div>
          )}
        </section>
      </main>

      {approvalRequest && (
        <ApprovalDialog
          step={approvalRequest.step}
          reason={approvalRequest.reason}
          onApprove={handleApprove}
          onReject={(reason) => handleReject(reason)}
        />
      )}
    </div>
  )
}

export default App