/**
 * LLM 调用封装 — 支持 MiniMax / OpenAI 兼容接口
 *
 * 环境变量：
 *   LLM_API_KEY — API 密钥
 *   LLM_BASE_URL — API 地址（默认 https://api.minimax.chat/v1）
 *   LLM_MODEL — 模型名（默认 MiniMax-M2.7）
 */
import { Message, ChatOptions } from './types'

const DEFAULT_MODEL = 'MiniMax-M2.7'
const BASE_URL = 'https://api.minimax.chat/v1'
const REQUEST_TIMEOUT_MS = 30_000
const MAX_RETRIES = 3
const BASE_RETRY_DELAY_MS = 30_000

export function getApiKey(): string {
  const key = process.env.LLM_API_KEY || process.env.OPENAI_API_KEY
  if (!key) throw new Error('[LLM] 未设置 LLM_API_KEY 环境变量')
  return key
}

export function getBaseUrl(): string {
  return process.env.LLM_BASE_URL || BASE_URL
}

export function getModel(): string {
  return process.env.LLM_MODEL || DEFAULT_MODEL
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timeoutId)
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms))
}

export async function chat(messages: Message[], options: ChatOptions = {}): Promise<string> {
  const apiKey = getApiKey()
  const baseUrl = getBaseUrl()
  const model = options.model || getModel()
  const temperature = options.temperature ?? 0.7
  const maxTokens = options.maxTokens ?? 2048

  const url = `${baseUrl}/chat/completions`

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens })
        },
        REQUEST_TIMEOUT_MS
      )

      if (!response.ok) {
        const errorText = await response.text()
        if (response.status >= 400 && response.status < 500) {
          throw new Error(`[LLM] API 请求失败: ${response.status} ${errorText}`)
        }
        // 5xx 重试
        throw new Error(`[LLM] 服务器错误: ${response.status} ${errorText}`)
      }

      const data: any = await response.json()
      if (!data.choices?.[0]?.message?.content) {
        throw new Error(`[LLM] 响应格式异常: ${JSON.stringify(data)}`)
      }
      return data.choices[0].message.content

    } catch (err) {
      if (attempt >= MAX_RETRIES - 1) throw err
      const msg = err instanceof Error ? err.message : String(err)
      console.warn(`[LLM] 第 ${attempt + 1} 次请求失败（${msg}），等待 ${BASE_RETRY_DELAY_MS}ms 后重试...`)
      await sleep(BASE_RETRY_DELAY_MS)
    }
  }
  throw new Error('[LLM] 未知错误')
}

export function buildDecomposePrompt(task: string): Message[] {
  return [
    {
      role: 'system',
      content: `你是一个任务拆解专家。用户输入一个任务，你需要将其拆解成多个具体的执行步骤。

要求：
1. 每个步骤必须是原子性的（一个步骤只做一件事）
2. 步骤之间有明确的依赖关系和执行顺序
3. 每个步骤需要包含：name（步骤名称）、action（动作类型）、params（动作参数）
4. 只拆解，不需要执行

支持的 action 类型：
- scan_files: 扫描目录下的文件，params: { path: string, pattern?: string }
- read_file: 读取文件内容，params: { path: string }
- write_file: 写入文件内容，params: { path: string, content: string }
- exec_command: 执行系统命令，params: { command: string, cwd?: string }
- create_dir: 创建目录，params: { path: string }
- move_file: 移动文件，params: { from: string, to: string }
- delete_file: 删除文件，params: { path: string }

输出格式（严格返回 JSON 数组）：
[
  { "name": "步骤1名称", "action": "scan_files", "params": { "path": "xxx" } },
  { "name": "步骤2名称", "action": "read_file", "params": { "path": "xxx" } }
]

只返回 JSON，不要有其他内容。`
    },
    { role: 'user', content: `拆解以下任务：\n${task}` }
  ]
}

export function buildHintPrompt(hints: string, task: string): Message[] {
  return [
    { role: 'system', content: `你是一个任务执行专家。参考历史经验提示，但不要被束缚，灵活调整。\n\n=== 历史经验提示 ===\n${hints}\n=== 历史经验提示结束 ===` },
    { role: 'user', content: task }
  ]
}

export function buildJudgePrompt(
  stepName: string,
  stepAction: string,
  stepInput: unknown,
  stepOutput: unknown,
  stepAttempts: number
): Message[] {
  return [
    {
      role: 'system',
      content: `你是一个执行结果判断专家。你需要判断 Agent 步骤执行的结果，决定下一步操作。

执行状态定义：
- continue: 执行成功，继续下一步
- retry: 执行失败但值得重试（原因可能是临时性错误）
- substitute: 执行失败，需要换方案（原因可能是方法本身有问题）
- wait: 执行成功但需要人类确认（涉及不可逆操作、批量操作、系统路径等）
- done: 任务已完成

判断规则：
1. 如果 output 中 success=false 或有 error 字段，优先 retry（最多3次），3次后仍失败则 substitute
2. 如果涉及 delete、move、rm 等不可逆操作，触发 wait
3. 如果涉及系统关键目录（/System、/Windows、/Program Files 等），触发 wait
4. 如果批量操作（>5个文件），触发 wait
5. 执行结果符合预期则 continue

输出格式（严格返回 JSON）：
{ "decision": "continue|retry|substitute|wait|done", "reason": "判断理由", "output": <结果数据> }

只返回 JSON，不要有其他内容。`
    },
    {
      role: 'user',
      content: `步骤名称: ${stepName}\n动作类型: ${stepAction}\n输入参数: ${JSON.stringify(stepInput)}\n执行结果: ${JSON.stringify(stepOutput)}\n重试次数: ${stepAttempts}\n\n判断下一步操作：`
    }
  ]
}

export function parseJudgeResult(text: string): {
  decision: 'continue' | 'retry' | 'substitute' | 'wait' | 'done'
  reason: string
  output: unknown
} {
  const jsonMatch = text.match(/```json\n?([\s\S]*?)\n?```/) ||
                    text.match(/```\n?([\s\S]*?)\n?```/) ||
                    text.match(/(\{[\s\S]*\})/)
  let jsonStr = jsonMatch ? jsonMatch[1] : text
  jsonStr = jsonStr.replace(/```json|```/g, '').trim()
  try {
    const result = JSON.parse(jsonStr)
    return { decision: result.decision || 'continue', reason: result.reason || '', output: result.output !== undefined ? result.output : null }
  } catch {
    return { decision: 'continue', reason: '解析失败，默认继续', output: null }
  }
}

export function buildExtractPrompt(sessionRecord: {
  task: string
  taskType: string
  toolSequence: string[]
  success: boolean
  duration: number
}): Message[] {
  return [
    {
      role: 'system',
      content: `你是一个经验抽取专家。你需要从已完成的 Session 中提取可复用的模式。

输出格式（严格返回 JSON）：
{
  "name": "模式名称（如：Node.js 调试模式）",
  "taskType": "任务类型（如：debug）",
  "triggerKeywords": ["调试", "node", "报错"],
  "toolSequence": ["scan_files", "read_file", "exec_command"],
  "contextRequirements": ["package.json", "error message"],
  "hints": "给 LLM 的提示文字，描述这个任务成功完成的关键"
}

要求：
- name 要简洁，能一眼看出是什么模式
- triggerKeywords 填写 3-5 个能触发这个模式的关键词
- toolSequence 填写典型的工具调用序列
- contextRequirements 填写执行这个模式需要的上下文字段
- hints 填写 1-2 句话，说明成功关键

只返回 JSON，不要有其他内容。`
    },
    {
      role: 'user',
      content: `分析以下 Session，提取可复用的模式：
任务描述: ${sessionRecord.task}
任务类型: ${sessionRecord.taskType}
工具序列: ${sessionRecord.toolSequence.join(' → ')}
执行结果: ${sessionRecord.success ? '成功' : '失败'}
耗时: ${Math.round(sessionRecord.duration / 1000)}秒

提取这个任务的模式特征：`
    }
  ]
}
