/**
 * Pattern Extractor — LLM 模式抽取
 */
import { v4 as uuidv4 } from 'uuid'
import { Session, SkillPattern } from '../types'
import { chat, buildExtractPrompt } from '../llm'
import { extractSessionRecord } from './session-reviewer'

export async function extractPattern(session: Session): Promise<SkillPattern | null> {
  try {
    const record = extractSessionRecord(session)
    const messages = buildExtractPrompt(record)
    const response = await chat(messages, { temperature: 0.5, maxTokens: 1024 })
    const parsed = parseExtractResult(response)
    if (!parsed || !parsed.name) return null
    return {
      id: `pattern_${uuidv4().slice(0, 8)}`,
      name: parsed.name,
      taskType: parsed.taskType || 'general',
      triggerKeywords: parsed.triggerKeywords || [],
      toolSequence: parsed.toolSequence || [],
      contextRequirements: parsed.contextRequirements || [],
      successRate: session.status === 'completed' ? 1.0 : 0.0,
      usageCount: 0,
      lastUsedAt: Date.now(),
      hints: parsed.hints || '',
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  } catch (e) {
    console.error('[PatternExtractor] 模式抽取失败:', e)
    return null
  }
}

function parseExtractResult(text: string): any {
  const jsonMatch = text.match(/```json\n?([\s\S]*?)\n?```/) ||
                    text.match(/```\n?([\s\S]*?)\n?```/) ||
                    text.match(/(\{[\s\S]*\})/)
  let jsonStr = jsonMatch ? jsonMatch[1] : text
  jsonStr = jsonStr.replace(/```json|```/g, '').trim()
  try {
    return JSON.parse(jsonStr)
  } catch {
    return null
  }
}
