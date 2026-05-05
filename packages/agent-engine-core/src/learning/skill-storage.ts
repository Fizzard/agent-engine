/**
 * Pattern Storage — JSON 文件持久化
 *
 * 独立于 Electron，用 app.getPath 在 core 层不适用，
 * 所以 basePath 通过环境变量或构造函数外部注入。
 */
import { readFile, writeFile, mkdir } from 'fs/promises'
import { existsSync } from 'fs'
import { join } from 'path'
import { v4 as uuidv4 } from 'uuid'
import { SkillPattern } from '../types'

interface PatternIndex {
  [taskType: string]: string[]
}

export class PatternStorage {
  private basePath: string
  private indexPath: string
  private index: PatternIndex = {}

  constructor(basePath?: string) {
    this.basePath = basePath || process.env.PATTERN_BASE_PATH || join(process.cwd(), '.agent-patterns')
    this.indexPath = join(this.basePath, 'index.json')
  }

  async init(): Promise<void> {
    await mkdir(this.basePath, { recursive: true })
    if (existsSync(this.indexPath)) {
      try {
        const data = await readFile(this.indexPath, 'utf-8')
        this.index = JSON.parse(data)
      } catch {
        this.index = {}
      }
    }
    console.log('[PatternStorage] 初始化完成, basePath:', this.basePath)
  }

  async savePattern(pattern: SkillPattern): Promise<void> {
    const filePath = join(this.basePath, `${pattern.id}.json`)
    await writeFile(filePath, JSON.stringify(pattern, null, 2), 'utf-8')
    if (!this.index[pattern.taskType]) this.index[pattern.taskType] = []
    if (!this.index[pattern.taskType].includes(pattern.id)) {
      this.index[pattern.taskType].push(pattern.id)
    }
    await this.saveIndex()
  }

  async getPattern(id: string): Promise<SkillPattern | null> {
    const filePath = join(this.basePath, `${id}.json`)
    if (!existsSync(filePath)) return null
    try {
      const data = await readFile(filePath, 'utf-8')
      return JSON.parse(data)
    } catch {
      return null
    }
  }

  async getPatternsByType(taskType: string): Promise<SkillPattern[]> {
    const ids = this.index[taskType] || []
    const patterns: SkillPattern[] = []
    for (const id of ids) {
      const p = await this.getPattern(id)
      if (p) patterns.push(p)
    }
    return patterns
  }

  async touchPattern(id: string): Promise<void> {
    const p = await this.getPattern(id)
    if (p) {
      p.lastUsedAt = Date.now()
      p.usageCount++
      p.updatedAt = Date.now()
      await this.savePattern(p)
    }
  }

  private async saveIndex(): Promise<void> {
    await writeFile(this.indexPath, JSON.stringify(this.index, null, 2), 'utf-8')
  }
}
