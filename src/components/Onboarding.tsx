import { useState } from 'react'

export default function Onboarding() {
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState('https://api.minimax.chat/v1')
  const [storage, setStorage] = useState<'sqlite' | 'json'>('sqlite')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function handleFinish() {
    if (!apiKey.trim()) {
      setError('请输入 API Key')
      return
    }
    setSaving(true)
    setError('')
    try {
      await (window as any).agentAPI.setConfig({
        llmApiKey: apiKey.trim(),
        llmBaseUrl: baseUrl.trim(),
        sessionStorage: storage,
      })
      // 通知主进程重启
      await (window as any).agentAPI.reloadAfterSetup()
    } catch (e) {
      setError('保存失败')
      setSaving(false)
    }
  }

  return (
    <div className="onboarding">
      <div className="onboarding-header">
        <h1>🤖 AgentEngine</h1>
        <p>首次设置 — 配置你的 LLM API</p>
      </div>

      <div className="onboarding-body">
        <div className="field">
          <label>API Key <span className="required">*</span></label>
          <input
            type="password"
            value={apiKey}
            onChange={e => setApiKey(e.target.value)}
            placeholder="sk-cp-..."
            autoFocus
          />
          <span className="hint">从 MiniMax 控制台获取 API Key</span>
        </div>

        <div className="field">
          <label>API 地址</label>
          <input
            type="text"
            value={baseUrl}
            onChange={e => setBaseUrl(e.target.value)}
            placeholder="https://api.minimax.chat/v1"
          />
          <span className="hint">MiniMax API 地址，保持默认即可</span>
        </div>

        <div className="field">
          <label>存储后端</label>
          <div className="storage-options">
            <label className={`radio-card ${storage === 'sqlite' ? 'selected' : ''}`}>
              <input
                type="radio"
                value="sqlite"
                checked={storage === 'sqlite'}
                onChange={() => setStorage('sqlite')}
              />
              <div className="radio-content">
                <strong>SQLite</strong>
                <span>生产推荐，断电不丢</span>
              </div>
            </label>
            <label className={`radio-card ${storage === 'json' ? 'selected' : ''}`}>
              <input
                type="radio"
                value="json"
                checked={storage === 'json'}
                onChange={() => setStorage('json')}
              />
              <div className="radio-content">
                <strong>JSON 文件</strong>
                <span>开发用，简单</span>
              </div>
            </label>
          </div>
        </div>

        {error && <div className="error">{error}</div>}
      </div>

      <div className="onboarding-footer">
        <button
          className="btn-primary"
          onClick={handleFinish}
          disabled={saving || !apiKey.trim()}
        >
          {saving ? '保存中...' : '✅ 开始使用'}
        </button>
      </div>
    </div>
  )
}
