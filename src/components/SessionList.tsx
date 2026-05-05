import { Session } from '../../packages/agent-engine-core/src/types'

interface SessionListProps {
  sessions: Session[]
  selectedId?: string
  onSelect: (id: string) => void
}

export default function SessionList({ sessions, selectedId, onSelect }: SessionListProps) {
  const statusColors: Record<Session['status'], string> = {
    running: '#4CAF50',
    paused: '#FFC107',
    completed: '#2196F3',
    failed: '#F44336'
  }

  return (
    <div className="session-list">
      <h3>任务列表</h3>
      {sessions.length === 0 ? (
        <p className="empty">暂无任务</p>
      ) : (
        <ul>
          {sessions.map((session) => (
            <li
              key={session.id}
              className={session.id === selectedId ? 'selected' : ''}
              onClick={() => onSelect(session.id)}
            >
              <span
                className="status-dot"
                style={{ backgroundColor: statusColors[session.status] }}
              />
              <span className="task-preview">{session.task}</span>
              <span className="step-count">
                {session.steps.filter(s => s.status === 'success').length}/{session.steps.length}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}