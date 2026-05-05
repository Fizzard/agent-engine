/**
 * P2: MCP 扩展实测 (Git / npm / HTTP)
 * 测试 http_request / git / npm 三个新工具是否正确注册并执行
 */
const { executeTool, getTool, getAllTools } = require('./packages/agent-engine-core/dist/mcp')
const fs = require('fs')

async function main() {
  console.log('=== P2: MCP 扩展实测 ===\n')

  // 1. 工具注册检查
  console.log('[1] 工具注册检查')
  const allTools = getAllTools()
  const newTools = ['http_request', 'git', 'npm']
  for (const name of newTools) {
    const handler = getTool(name)
    const def = allTools.find(t => t.name === name)
    const ok = !!handler && !!def
    console.log(`  ${name}: ${ok ? '✅' : '❌'} handler=${!!handler} def=${!!def}`)
  }

  // 2. HTTP 工具测试（GET）
  console.log('\n[2] http_request — GET httpbin.org/get')
  const httpResult = await executeTool('http_request', { url: 'https://httpbin.org/get', method: 'GET' })
  console.log(`  success: ${httpResult.success}`)
  if (httpResult.success) {
    console.log(`  status: ${httpResult.data.status}`)
    console.log(`  ✅ HTTP 工具正常`)
  } else {
    console.log(`  ❌ ${httpResult.error}`)
  }

  // 3. HTTP POST + JSON body
  console.log('\n[3] http_request — POST httpbin.org/post (JSON body)')
  const httpPostResult = await executeTool('http_request', {
    url: 'https://httpbin.org/post',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hello: 'agent-engine', version: '1.0' })
  })
  console.log(`  success: ${httpPostResult.success}`)
  if (httpPostResult.success) {
    const body = typeof httpPostResult.data.body === 'string'
      ? JSON.parse(httpPostResult.data.body)
      : httpPostResult.data.body
    console.log(`  echo: ${JSON.stringify(body.json || {})}`)
    console.log(`  ✅ HTTP POST 正常`)
  } else {
    console.log(`  ❌ ${httpPostResult.error}`)
  }

  // 4. HTTP SSRF 防护测试
  console.log('\n[4] http_request — SSRF 防护 (禁止 localhost)')
  const ssrfResult = await executeTool('http_request', { url: 'http://127.0.0.1:9999/nope' })
  console.log(`  blocked: ${!ssrfResult.success ? '✅ 正确拒绝' : '❌ 未拦截'}`)
  if (!ssrfResult.success) console.log(`  error: ${ssrfResult.error}`)

  // 5. Git 工具测试
  console.log('\n[5] git — git status (本仓库)')
  const gitResult = await executeTool('git', { command: 'status --short', cwd: '/mnt/d/agent-engine' })
  console.log(`  success: ${gitResult.success}`)
  if (gitResult.success) {
    const lines = gitResult.data.split('\n').filter(Boolean)
    console.log(`  ${lines.length} 个文件变更`)
    console.log(`  ✅ Git 工具正常`)
  } else {
    console.log(`  ❌ ${gitResult.error}`)
  }

  // 6. Git log
  console.log('\n[6] git — git log --oneline -3')
  const gitLogResult = await executeTool('git', { command: 'log --oneline -3', cwd: '/mnt/d/agent-engine' })
  console.log(`  success: ${gitLogResult.success}`)
  if (gitLogResult.success) {
    console.log(`  ${gitLogResult.data.split('\n').slice(0, 3).join('\n  ')}`)
  } else {
    console.log(`  ❌ ${gitLogResult.error}`)
  }

  // 7. npm 工具测试
  console.log('\n[7] npm — npm --version')
  const npmResult = await executeTool('npm', { command: '--version', cwd: '/mnt/d/agent-engine' })
  console.log(`  success: ${npmResult.success}`)
  if (npmResult.success) {
    console.log(`  npm version: ${npmResult.data.trim()}`)
    console.log(`  ✅ npm 工具正常`)
  } else {
    console.log(`  ❌ ${npmResult.error}`)
  }

  // 8. npm install --dry-run
  console.log('\n[8] npm — npm list --depth=0 --dry-run')
  const npmListResult = await executeTool('npm', { command: 'list --depth=0 --json', cwd: '/mnt/d/agent-engine' })
  console.log(`  success: ${npmListResult.success}`)
  if (npmListResult.success) {
    try {
      const info = JSON.parse(npmListResult.data)
      console.log(`  dependencies: ${Object.keys(info.dependencies || {}).length} 个`)
      console.log(`  devDependencies: ${Object.keys(info.devDependencies || {}).length} 个`)
      console.log(`  ✅ npm list 正常`)
    } catch {
      console.log(`  data: ${npmListResult.data.slice(0, 100)}...`)
    }
  } else {
    console.log(`  ❌ ${npmListResult.error}`)
  }

  console.log('\n=== P2 实测完成 ===')
}

main().catch(e => { console.error(e); process.exit(1) })
