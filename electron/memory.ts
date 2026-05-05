import { join } from 'path'
import { app } from 'electron'

export interface LongTermMemory {
  id: string
  type: 'experience' | 'knowledge' | 'lesson'
  content: string
  createdAt: number
  lastUsedAt: number
  useCount: number
}

export interface UserPreferences {
  preferredLanguage: string
  confirmThreshold: number
  excludedPaths: string[]
  allowedExtensions: string[]
}

interface MemoryData {
  longTerm: LongTermMemory[]
  preferences: UserPreferences
}

const DEFAULT_PREFERENCES: UserPreferences = {
  preferredLanguage: 'zh-CN',
  confirmThreshold: 5,
  excludedPaths: [
    '/System',
    '/Library',
    '/Windows/System32',
    'C:\\Windows',
    'C:\\Program Files'
  ],
  allowedExtensions: ['.txt', '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.png', '.jpg', '.jpeg']
}

class MemoryStore {
  private dbPath: string
  private memory: MemoryData = {
    longTerm: [],
    preferences: { ...DEFAULT_PREFERENCES }
  }

  constructor() {
    const userDataPath = app.getPath('userData')
    this.dbPath = join(userDataPath, 'memory.json')
  }

  async init(): Promise<void> {
    console.log('[MemoryStore] 初始化完成')
  }

  async addMemory(type: LongTermMemory['type'], content: string): Promise<LongTermMemory> {
    const entry: LongTermMemory = {
      id: `mem_${Date.now()}`,
      type,
      content,
      createdAt: Date.now(),
      lastUsedAt: Date.now(),
      useCount: 0
    }
    this.memory.longTerm.push(entry)
    await this.save()
    return entry
  }

  async retrieve(query: string): Promise<LongTermMemory[]> {
    const keywords = query.toLowerCase().split(/\s+/)
    return this.memory.longTerm
      .filter(mem => {
        const content = mem.content.toLowerCase()
        return keywords.some(kw => content.includes(kw))
      })
      .sort((a, b) => b.useCount - a.useCount)
  }

  async touchMemory(id: string): Promise<void> {
    const mem = this.memory.longTerm.find(m => m.id === id)
    if (mem) {
      mem.lastUsedAt = Date.now()
      mem.useCount++
      await this.save()
    }
  }

  getPreferences(): UserPreferences {
    return this.memory.preferences
  }

  async updatePreferences(updates: Partial<UserPreferences>): Promise<void> {
    this.memory.preferences = {
      ...this.memory.preferences,
      ...updates
    }
    await this.save()
  }

  private async save(): Promise<void> {
    // TODO: 实现文件持久化
  }
}

import { Session } from '../packages/agent-engine-core/src/types'

export class Memory {
  private store: MemoryStore

  constructor() {
    this.store = new MemoryStore()
  }

  async init(): Promise<void> {
    await this.store.init()
  }

  async addExperience(content: string): Promise<LongTermMemory> {
    return this.store.addMemory('experience', content)
  }

  async addKnowledge(content: string): Promise<LongTermMemory> {
    return this.store.addMemory('knowledge', content)
  }

  async addLesson(content: string): Promise<LongTermMemory> {
    return this.store.addMemory('lesson', content)
  }

  async retrieve(query: string): Promise<LongTermMemory[]> {
    return this.store.retrieve(query)
  }

  getPreferences(): UserPreferences {
    return this.store.getPreferences()
  }

  async updatePreferences(updates: Partial<UserPreferences>): Promise<void> {
    return this.store.updatePreferences(updates)
  }

  async learnFromSession(session: Session, outcome: 'success' | 'failed'): Promise<void> {
    const summary = `任务「${session.task}」${outcome === 'success' ? '成功' : '失败'}`

    if (outcome === 'failed') {
      const failedSteps = session.steps.filter(s => s.status === 'failed')
      const errors = failedSteps.map(s => s.error).join('; ')
      await this.addLesson(`${summary}。失败步骤: ${errors}`)
    } else {
      await this.addExperience(summary)
    }
  }
}