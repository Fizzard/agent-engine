/**
 * Minimal LLM test - 直接测试 MiniMax API 调用
 */
const https = require('https')

const API_KEY = 'sk-cp-QLQzc8DgPv4zsgo6PSnVxL1kOSvB_FyATSzVNprPrDjYW8cyankDHxpWJ--Ci2Zfojog9qs7A95GC7ZySWWvhFDgHk7HnjEtFRXHE5WAtrEtpfrfcKk2EIg'
const BASE_URL = 'api.minimax.chat'
const MODEL = 'MiniMax-M2.7'

function chat(messages, opts = {}) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      model: MODEL,
      messages: messages.map(m => ({ role: m.role, content: m.content })),
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens ?? 1024
    })

    const options = {
      hostname: BASE_URL,
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      }
    }

    const req = https.request(options, (res) => {
      let data = ''
      res.on('data', chunk => data += chunk)
      res.on('end', () => {
        try {
          const json = JSON.parse(data)
          if (json.error) {
            reject(new Error(json.error.message || JSON.stringify(json.error)))
          } else {
            resolve(json.choices?.[0]?.message?.content || '')
          }
        } catch (e) {
          reject(new Error(`JSON parse failed: ${data.slice(0, 200)}`))
        }
      })
    })

    req.setTimeout(35000, () => {
      req.destroy()
      reject(new Error('Request timeout after 35s'))
    })

    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

async function main() {
  console.log('Testing MiniMax API connection...\n')

  // Test 1: Simple chat
  try {
    console.log('Test 1: Simple chat...')
    const response = await chat([
      { role: 'user', content: 'Say "hello" in Chinese' }
    ], { temperature: 0, maxTokens: 50 })
    console.log('Response:', response.slice(0, 100))
    console.log('✅ API connection OK\n')
  } catch (e) {
    console.log('❌ API error:', e.message)
    process.exit(1)
  }

  // Test 2: Task decomposition
  try {
    console.log('Test 2: Task decomposition...')
    const response = await chat([
      { role: 'system', content: '你是一个任务拆解专家。把用户任务拆解为具体步骤。返回 JSON 格式：[{ "name": "步骤名称", "action": "动作", "params": {} }]。只返回 JSON，不要其他内容。' },
      { role: 'user', content: '在 /tmp 目录下创建 hello.txt，写入 "hello"，然后读取' }
    ], { temperature: 0.3, maxTokens: 512 })
    console.log('Plan:', response.slice(0, 300))
    console.log('✅ Task decomposition OK\n')
  } catch (e) {
    console.log('❌ Decomposition error:', e.message)
  }

  console.log('All tests passed!')
}

main().catch(console.error)