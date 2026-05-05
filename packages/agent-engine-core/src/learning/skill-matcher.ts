/**
 * Skill Matcher — 历史模式匹配 + Hint 生成
 */
import { PatternStorage } from './skill-storage'
import { SkillPattern, MatchResult } from '../types'

const STOP_WORDS = new Set([
  '的', '了', '在', '是', '我', '你', '他', '她', '它', '们',
  '这', '那', '什么', '怎么', '如何', '帮忙', '帮助', '一下',
  '可以', '请', '把', '帮我', '给我',
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been',
  'to', 'of', 'in', 'for', 'on', 'with', 'that', 'this', 'it'
])

class SkillMatcherImpl {
  constructor(private storage: PatternStorage) {}

  async match(task: string, taskType?: string, limit = 3): Promise<MatchResult[]> {
    const keywords = extractKeywords(task)
    const candidates: SkillPattern[] = []

    if (taskType) {
      const typePatterns = await this.storage.getPatternsByType(taskType)
      candidates.push(...typePatterns)
    }

    // 去重
    const seen = new Set(candidates.map(p => p.id))
    const final: SkillPattern[] = []
    for (const c of candidates) {
      if (!seen.has(c.id)) { final.push(c); seen.add(c.id) }
    }

    const results: MatchResult[] = []
    for (const pattern of final) {
      const matchedKeywords = keywords.filter(kw =>
        pattern.triggerKeywords.some(tk => tk.toLowerCase().includes(kw.toLowerCase()))
      )
      if (matchedKeywords.length === 0) {
        const hasFallback = pattern.triggerKeywords.some(tk => task.toLowerCase().includes(tk.toLowerCase()))
        if (!hasFallback) continue
        matchedKeywords.push(...pattern.triggerKeywords.slice(0, 1))
      }
      const score = matchedKeywords.length * pattern.successRate * Math.log1p(pattern.usageCount)
      results.push({ pattern, score, matchedKeywords })
    }

    results.sort((a, b) => b.score - a.score)
    return results.slice(0, limit)
  }

  async buildHints(task: string, taskType?: string): Promise<string> {
    const matches = await this.match(task, taskType)
    if (matches.length === 0) return ''
    const lines = matches.map(m =>
      `[历史模式] ${m.pattern.name} — 成功率 ${Math.round(m.pattern.successRate * 100)}%（匹配词: ${m.matchedKeywords.join(', ')}）\n${m.pattern.hints}`
    )
    return `\n\n=== 基于历史经验 ===\n${lines.join('\n\n')}\n==================\n`
  }

  async updateSuccessRate(patternId: string, success: boolean): Promise<void> {
    const p = await this.storage.getPattern(patternId)
    if (!p) return
    const alpha = 0.3
    p.successRate = Math.max(0, Math.min(1, success
      ? p.successRate + alpha * (1 - p.successRate)
      : p.successRate + alpha * (0 - p.successRate)
    ))
    p.updatedAt = Date.now()
    await this.storage.savePattern(p)
  }
}

function extractKeywords(task: string): string[] {
  return task
    .toLowerCase()
    .replace(/[^\w\s\u4e00-\u9fff]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1 && !STOP_WORDS.has(w))
}

export { SkillMatcherImpl as SkillMatcher }
export { extractKeywords }
