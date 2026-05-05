/**
 * Learning Engine — 整合 pattern 抽取/匹配/注入
 */
import { Session } from '../types'
import { PatternStorage } from './skill-storage'
import { extractPattern } from './pattern-extractor'
import { SkillMatcher } from './skill-matcher'

export class LearningEngine {
  private storage: PatternStorage
  private matcher: SkillMatcher

  constructor(basePath?: string) {
    this.storage = new PatternStorage(basePath)
    this.matcher = new SkillMatcher(this.storage)
  }

  async init(): Promise<void> {
    await this.storage.init()
    console.log('[LearningEngine] 初始化完成')
  }

  async onTaskComplete(session: Session): Promise<void> {
    if (session.status !== 'completed') return
    if (session.steps.length < 2) return
    const pattern = await extractPattern(session)
    if (pattern) {
      await this.storage.savePattern(pattern)
      console.log(`[LearningEngine] 模式已保存: ${pattern.name} (${pattern.id})`)
    }
  }

  async getHintsForTask(task: string, taskType?: string): Promise<string> {
    return this.matcher.buildHints(task, taskType)
  }

  async matchPatterns(task: string, taskType?: string) {
    return this.matcher.match(task, taskType)
  }

  async updatePatternSuccess(patternId: string, success: boolean): Promise<void> {
    await this.matcher.updateSuccessRate(patternId, success)
  }

  getStorage(): PatternStorage {
    return this.storage
  }
}
