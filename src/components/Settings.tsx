import { useState, useEffect } from 'react'

interface AppConfig {
  llmApiKey: string
  llmBaseUrl: string
  llmModel: string
  llmTemperature: number
  llmTimeoutMs: number
  batchThreshold: number
  maxRetries: number
  systemPaths: string[]
  sessionStorage: 'json' | 'sqlite'
  preferredLanguage: string
  autoResumeOnStartup: boolean
}

interface JudgeRules {
  batchThreshold: number
  maxRetries: number
  systemPaths: string[]
  irreversibleActions: string[]
}

export default function Settings() {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [pendingRestart, setPendingRestart] = useState(false)

  useEffect(() => {
    loadConfig()
  }, [])

  async function loadConfig() {
    try {
      const cfg = await (window as any).agentAPI.getConfig()
      setConfig(cfg)
    } catch (e) {
      setError('加载配置失败')
    } finally {
      setLoading(false)
    }
  }

  async function handleSave() {
    if (!config) return
    setSaving(true)
    setSaved(false)
    setError('')
    try {
      await (window as any).agentAPI.setConfig(config)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch (e) {
      setError('保存失败')
    } finally {
      setSaving(false)
    }
  }

  function updateConfig(key: keyof AppConfig, value: unknown) {
    if (!config) return
    const wasStorage = config.sessionStorage
    const isStorage = key === 'sessionStorage' ? value : wasStorage
    setConfig({ ...config, [key]: value })
    // 切换存储后端需要重启才生效
    if (key === 'sessionStorage' && value !== wasStorage) {
      setPendingRestart(true)
    }
  }

  if (loading) return <div className="settings">加载中...</div>
  if (!config) return <div className="settings">加载失败</div>

  return (
    <div className="settings">
      <h2>⚙️ 设置</h2>

      {error && <div className="error">{error}</div>}
      {saved && <div className="success">✅ 配置已保存</div>}

      {/* LLM 配置 */}
      <section>
        <h3>🤖 LLM 配置</h3>
        <div className="field">
          <label>API Key</label>
          <input
            type="password"
            value={config.llmApiKey}
            onChange={e => updateConfig('llmApiKey', e.target.value)}
            placeholder="输入 MiniMax API Key"
          />
        </div>
        <div className="field">
          <label>API 地址</label>
          <input
            type="text"
            value={config.llmBaseUrl}
            onChange={e => updateConfig('llmBaseUrl', e.target.value)}
            placeholder="https://api.minimax.chat/v1"
          />
        </div>
        <div className="field">
          <label>模型名称</label>
          <input
            type="text"
            value={config.llmModel}
            onChange={e => updateConfig('llmModel', e.target.value)}
          />
        </div>
        <div className="field">
          <label>Temperature ({config.llmTemperature})</label>
          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            value={config.llmTemperature}
            onChange={e => updateConfig('llmTemperature', parseFloat(e.target.value))}
          />
        </div>
        <div className="field">
          <label>请求超时 (ms)</label>
          <input
            type="number"
            value={config.llmTimeoutMs}
            onChange={e => updateConfig('llmTimeoutMs', parseInt(e.target.value))}
            min="5000"
            max="120000"
          />
        </div>
      </section>

      {/* Judge 配置 */}
      <section>
        <h3>🛡️ 权限与审核配置</h3>
        <div className="field">
          <label>批量操作阈值</label>
          <input
            type="number"
            value={config.batchThreshold}
            onChange={e => updateConfig('batchThreshold', parseInt(e.target.value))}
            min="1"
            max="100"
          />
          <span className="hint">超过此数量的文件操作需要人工审核</span>
        </div>
        <div className="field">
          <label>最大重试次数</label>
          <input
            type="number"
            value={config.maxRetries}
            onChange={e => updateConfig('maxRetries', parseInt(e.target.value))}
            min="1"
            max="10"
          />
        </div>
      </section>


      {/* Judge 规则（高级） */}
      <section>
        <h3>⚖️ Judge 规则（高级）</h3>
        <div className="field">
          <label>批量阈值</label>
          <input
            type="number"
            defaultValue={5}
            min={1}
            max={100}
            id="judge-batch-threshold"
          />
          <span className="hint">文件操作超过此数量触发审核</span>
        </div>
        <div className="field">
          <label>最大重试</label>
          <input
            type="number"
            defaultValue={3}
            min={1}
            max={10}
            id="judge-max-retries"
          />
        </div>
        <div className="field">
          <label>禁止的操作类型</label>
          <div className="tag-list">
            {['delete', 'remove', 'move', 'rm', 'rmdir', 'delete_file', 'move_file'].map(a => (
              <span key={a} className="tag">{a}</span>
            ))}
          </div>
        </div>
        <div className="actions">
          <button onClick={async () => {
            const threshold = parseInt((document.getElementById('judge-batch-threshold') as HTMLInputElement).value)
            const retries = parseInt((document.getElementById('judge-max-retries') as HTMLInputElement).value)
            await (window as any).agentAPI.setJudgeRules({
              batchThreshold: isNaN(threshold) ? 5 : threshold,
              maxRetries: isNaN(retries) ? 3 : retries,
            })
            alert('Judge 规则已更新（将在下次任务生效）')
          }}>
            💾 保存 Judge 规则
          </button>
        </div>
      </section>

      {/* 通用 */}
      <section>
        <h3>🌐 通用设置</h3>
        <div className="field">
          <label>Session 存储后端</label>
          <select
            value={config.sessionStorage}
            onChange={e => updateConfig('sessionStorage', e.target.value as 'json' | 'sqlite')}
          >
            <option value="json">JSON 文件（默认，开发用）</option>
            <option value="sqlite">SQLite（生产推荐，断电不丢）</option>
          </select>
          {pendingRestart && (
            <span className="hint warning">⚠️ 切换后端需要重启应用才生效</span>
          )}
        </div>
        <div className="field checkbox">
          <label>
            <input
              type="checkbox"
              checked={config.autoResumeOnStartup}
              onChange={e => updateConfig('autoResumeOnStartup', e.target.checked)}
            />
            启动时自动恢复上次中断的 Session
          </label>
        </div>
      </section>

      <div className="actions">
        <button onClick={handleSave} disabled={saving}>
          {saving ? '保存中...' : '💾 保存配置'}
        </button>
        {pendingRestart && (
          <span className="hint">切换存储后端后，请手动重启应用</span>
        )}
      </div>
    </div>
  )
}
