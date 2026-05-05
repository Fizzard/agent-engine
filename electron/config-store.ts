/**
 * 用户配置管理（electron-store）
 * 存储路径：用户数据目录下的 config-store.json
 */
import Store from 'electron-store'

export interface AppConfig {
  // LLM 配置
  llmApiKey: string
  llmBaseUrl: string
  llmModel: string
  llmTemperature: number
  llmTimeoutMs: number

  // Judge 配置
  batchThreshold: number
  maxRetries: number
  systemPaths: string[]

  // Session 存储
  sessionStorage: 'json' | 'sqlite'

  // 通用
  preferredLanguage: string
  autoResumeOnStartup: boolean
}

const DEFAULT_CONFIG: AppConfig = {
  llmApiKey: '',
  llmBaseUrl: 'https://api.minimax.chat/v1',
  llmModel: 'MiniMax-M2.7',
  llmTemperature: 0.7,
  llmTimeoutMs: 30000,
  batchThreshold: 5,
  maxRetries: 3,
  systemPaths: [
    '/System',
    '/Library',
    '/Windows/System32',
    '/Windows/SysWOW64',
    'C:\\Windows',
    'C:\\Program Files',
    'C:\\Program Files (x86)'
  ],
  sessionStorage: 'json',
  preferredLanguage: 'zh-CN',
  autoResumeOnStartup: true
}

export class ConfigStore {
  private store: Store<AppConfig>

  constructor() {
    this.store = new Store<AppConfig>({
      name: 'config-store',
      defaults: DEFAULT_CONFIG
    })
  }

  get<K extends keyof AppConfig>(key: K): AppConfig[K] {
    return this.store.get(key)
  }

  set<K extends keyof AppConfig>(key: K, value: AppConfig[K]): void {
    this.store.set(key, value)
  }

  getAll(): AppConfig {
    return {
      llmApiKey: this.store.get('llmApiKey'),
      llmBaseUrl: this.store.get('llmBaseUrl'),
      llmModel: this.store.get('llmModel'),
      llmTemperature: this.store.get('llmTemperature'),
      llmTimeoutMs: this.store.get('llmTimeoutMs'),
      batchThreshold: this.store.get('batchThreshold'),
      maxRetries: this.store.get('maxRetries'),
      systemPaths: this.store.get('systemPaths'),
      sessionStorage: this.store.get('sessionStorage'),
      preferredLanguage: this.store.get('preferredLanguage'),
      autoResumeOnStartup: this.store.get('autoResumeOnStartup')
    }
  }

  update(updates: Partial<AppConfig>): void {
    for (const [key, value] of Object.entries(updates)) {
      this.store.set(key as keyof AppConfig, value)
    }
  }

  reset(): void {
    this.store.clear()
    for (const [key, value] of Object.entries(DEFAULT_CONFIG)) {
      this.store.set(key as keyof AppConfig, value)
    }
  }
}
