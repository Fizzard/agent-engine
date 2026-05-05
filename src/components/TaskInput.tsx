import { useState } from 'react'

interface TaskInputProps {
  onSubmit: (task: string) => Promise<void>
}

export default function TaskInput({ onSubmit }: TaskInputProps) {
  const [task, setTask] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!task.trim() || loading) return

    setLoading(true)
    try {
      await onSubmit(task.trim())
      setTask('')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form className="task-input" onSubmit={handleSubmit}>
      <textarea
        value={task}
        onChange={(e) => setTask(e.target.value)}
        placeholder="输入任务描述，例如：帮我整理桌面上的文件"
        rows={3}
        disabled={loading}
      />
      <button type="submit" disabled={!task.trim() || loading}>
        {loading ? '执行中...' : '🚀 执行任务'}
      </button>
    </form>
  )
}