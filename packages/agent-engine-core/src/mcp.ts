/**
 * MCP (Model Context Protocol) 工具接口
 *
 * 定义 Agent 可以调用的所有工具，以及工具的执行、权限检查、日志
 */
import { spawn } from 'child_process'
import { readFile, writeFile, readdir, stat, mkdir, rename, unlink } from 'fs/promises'
import { join, extname, basename } from 'path'
import { ToolResult, ToolContext, ToolHandler, ToolDefinition } from './types'

// ======================
// 系统路径权限检查
// ======================
const SYSTEM_PATHS = [
  '/System', '/Library', '/Windows', '/Program Files',
  '/usr/sbin', '/bin/systemctl',
  'C:\\Windows', 'C:\\Program Files', 'C:\\Program Files (x86)'
]

function isSystemPath(p: string): boolean {
  if (!p) return false
  const lower = p.toLowerCase()
  return SYSTEM_PATHS.some(sp => lower.includes(sp.toLowerCase()))
}

// ======================
// 文件系统工具
// ======================

async function scanFilesTool(params: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const { path: dirPath, pattern } = params as { path?: string; pattern?: string }
  if (!dirPath || typeof dirPath !== 'string') return { success: false, error: '缺少 path 参数' }
  if (isSystemPath(dirPath)) return { success: false, error: `无权访问系统目录: ${dirPath}` }
  try {
    const files = await scanDirectory(dirPath, pattern || '*')
    return { success: true, data: { count: files.length, files } }
  } catch (e) {
    return { success: false, error: `扫描失败: ${e instanceof Error ? e.message : String(e)}` }
  }
}

async function scanDirectory(dirPath: string, pattern: string): Promise<string[]> {
  const entries = await readdir(dirPath, { withFileTypes: true })
  const matched: string[] = []
  for (const entry of entries) {
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      if (matchGlob(entry.name, pattern)) matched.push(full + '/')
      const sub = await scanDirectory(full, pattern)
      matched.push(...sub)
    } else if (matchGlob(entry.name, pattern)) {
      matched.push(full)
    }
  }
  return matched
}

function matchGlob(name: string, pattern: string): boolean {
  if (pattern === '*') return true
  const regex = new RegExp('^' + pattern.replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i')
  return regex.test(name)
}

async function readFileTool(params: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const { path: filePath, encoding } = params as { path?: string; encoding?: string }
  if (!filePath || typeof filePath !== 'string') return { success: false, error: '缺少 path 参数' }
  if (isSystemPath(filePath)) return { success: false, error: `无权访问系统路径: ${filePath}` }
  try {
    const content = await readFile(filePath, (encoding as BufferEncoding) || 'utf8')
    return { success: true, data: content.toString() }
  } catch (e) {
    return { success: false, error: `读取失败: ${e instanceof Error ? e.message : String(e)}` }
  }
}

async function writeFileTool(params: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const { path: filePath, content } = params as { path?: string; content?: string }
  if (!filePath || typeof filePath !== 'string') return { success: false, error: '缺少 path 参数' }
  if (!content || typeof content !== 'string') return { success: false, error: '缺少 content 参数' }
  if (isSystemPath(filePath)) return { success: false, error: `无权写入系统路径: ${filePath}` }
  try {
    await writeFile(filePath, content, 'utf8')
    return { success: true, data: `文件已写入: ${filePath}` }
  } catch (e) {
    return { success: false, error: `写入失败: ${e instanceof Error ? e.message : String(e)}` }
  }
}

async function createDirTool(params: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const { path: dirPath } = params as { path?: string }
  if (!dirPath || typeof dirPath !== 'string') return { success: false, error: '缺少 path 参数' }
  if (isSystemPath(dirPath)) return { success: false, error: `无权创建系统目录: ${dirPath}` }
  try {
    await mkdir(dirPath, { recursive: true })
    return { success: true, data: `目录已创建: ${dirPath}` }
  } catch (e) {
    return { success: false, error: `创建目录失败: ${e instanceof Error ? e.message : String(e)}` }
  }
}

async function moveFileTool(params: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const { from, to } = params as { from?: string; to?: string }
  if (!from || !to) return { success: false, error: '缺少 from 或 to 参数' }
  if (isSystemPath(from) || isSystemPath(to)) return { success: false, error: `无权移动系统路径` }
  try {
    await rename(from, to)
    return { success: true, data: `已移动: ${from} → ${to}` }
  } catch (e) {
    return { success: false, error: `移动失败: ${e instanceof Error ? e.message : String(e)}` }
  }
}

async function deleteFileTool(params: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const { path: filePath } = params as { path?: string }
  if (!filePath || typeof filePath !== 'string') return { success: false, error: '缺少 path 参数' }
  if (isSystemPath(filePath)) return { success: false, error: `无权删除系统路径: ${filePath}` }
  try {
    await unlink(filePath)
    return { success: true, data: `已删除: ${filePath}` }
  } catch (e) {
    return { success: false, error: `删除失败: ${e instanceof Error ? e.message : String(e)}` }
  }
}

async function execCommandTool(params: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const { command, cwd } = params as { command?: string; cwd?: string }
  if (!command || typeof command !== 'string') return { success: false, error: '缺少 command 参数' }
  const blocked = ['rm -rf /', 'rm -rf /*', 'format', 'del /f /q C:']
  if (blocked.some(b => command.toLowerCase().includes(b))) {
    return { success: false, error: '禁止执行危险命令' }
  }
  return new Promise(resolve => {
    const opts: any = { timeout: 30000, shell: true }
    if (cwd) opts.cwd = cwd
    const child = spawn(command, [], opts)
    let stdout = '', stderr = ''
    child.stdout?.on('data', d => { stdout += d.toString() })
    child.stderr?.on('data', d => { stderr += d.toString() })
    child.on('close', code => {
      if (code === 0) resolve({ success: true, data: stdout || '命令执行成功' })
      else resolve({ success: false, error: `命令失败 (code ${code}): ${stderr || stdout}` })
    })
    child.on('error', e => resolve({ success: false, error: e.message }))
  })
}

// ======================
// HTTP 请求工具
// ======================

async function httpRequestTool(params: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const { url, method = 'GET', headers = {}, body } = params as {
    url?: string; method?: string; headers?: Record<string, string>; body?: string
  }
  if (!url || typeof url !== 'string') return { success: false, error: '缺少 url 参数' }

  // 简单安全检查：禁止内网地址（避免 SSRF）
  const host = (() => { try { return new URL(url).hostname } catch { return '' } })()
  const blocked = ['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']
  if (blocked.some(b => host === b || host.startsWith(b + ':'))) {
    return { success: false, error: `禁止请求内网地址: ${host}` }
  }

  try {
    const response = await fetch(url, {
      method: String(method).toUpperCase(),
      headers: headers as Record<string, string>,
      body: body ? String(body) : undefined,
      signal: AbortSignal.timeout(30000)
    })
    const text = await response.text()
    return {
      success: true,
      data: {
        status: response.status,
        statusText: response.statusText,
        headers: Object.fromEntries(response.headers.entries()),
        body: text.slice(0, 5000) // 限制返回长度
      }
    }
  } catch (e) {
    return { success: false, error: `HTTP 请求失败: ${e instanceof Error ? e.message : String(e)}` }
  }
}

// ======================
// Git 工具
// ======================

async function gitTool(params: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const { repo, command, cwd } = params as { repo?: string; command?: string; cwd?: string }
  if (!command || typeof command !== 'string') return { success: false, error: '缺少 command 参数' }
  if (isSystemPath(cwd || '')) return { success: false, error: `无权访问系统路径: ${cwd}` }

  const blocked = ['git push --force', 'git push -f', 'rm -rf', 'del /']
  if (blocked.some(b => command.includes(b))) {
    return { success: false, error: `禁止执行危险 git 命令: ${command}` }
  }


  return new Promise(resolve => {
    const opts: any = { timeout: 60000, shell: true }
    if (cwd) opts.cwd = cwd
    const child = spawn(`git ${command}`, [], opts)
    let stdout = '', stderr = ''
    child.stdout?.on('data', d => { stdout += d.toString() })
    child.stderr?.on('data', d => { stderr += d.toString() })
    child.on('close', code => {
      if (code === 0) resolve({ success: true, data: stdout || 'git 命令执行成功' })
      else resolve({ success: false, error: `git 命令失败 (code ${code}): ${stderr || stdout}` })
    })
    child.on('error', e => resolve({ success: false, error: e.message }))
  })
}

// ======================
// npm 工具
// ======================


async function npmTool(params: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const { command, cwd, package: pkg } = params as {
    command?: string; cwd?: string; package?: string
  }
  if (!command && !pkg) return { success: false, error: '缺少 command 或 package 参数' }
  if (isSystemPath(cwd || '')) return { success: false, error: `无权访问系统路径: ${cwd}` }


  let fullCmd = 'npm '
  if (command) {
    fullCmd += command
  } else if (pkg) {
    // 推断 npm 命令：package 名含 @ 视为 install，否则视为 run
    fullCmd += pkg.startsWith('@') ? `install ${pkg}` : `run ${pkg}`
  }

  const blocked = ['npm publish', 'npm unpublish', 'npm login', 'npm adduser']
  if (blocked.some(b => fullCmd.includes(b))) {
    return { success: false, error: `禁止执行危险 npm 命令: ${fullCmd}` }
  }

  return new Promise(resolve => {
    const opts: any = { timeout: 120000, shell: true }
    if (cwd) opts.cwd = cwd
    const child = spawn(fullCmd, [], opts)
    let stdout = '', stderr = ''
    child.stdout?.on('data', d => { stdout += d.toString() })
    child.stderr?.on('data', d => { stderr += d.toString() })
    child.on('close', code => {
      if (code === 0) resolve({ success: true, data: stdout || `${fullCmd} 执行成功` })
      else resolve({ success: false, error: `${fullCmd} 失败 (code ${code}): ${stderr || stdout}` })
    })
    child.on('error', e => resolve({ success: false, error: e.message }))
  })
}


// ======================
// 工具注册表
// ======================
const TOOLS: Record<string, ToolHandler> = {
  scan_files: scanFilesTool,
  read_file: readFileTool,
  write_file: writeFileTool,
  create_dir: createDirTool,
  move_file: moveFileTool,
  delete_file: deleteFileTool,
  exec_command: execCommandTool,
  http_request: httpRequestTool,
  git: gitTool,
  npm: npmTool,
}

export function getTool(name: string): ToolHandler | undefined {
  return TOOLS[name]
}

export function getAllTools(): ToolDefinition[] {
  return [
    { name: 'scan_files', description: '扫描目录下的文件', params: { path: { type: 'string', description: '目录路径', required: true }, pattern: { type: 'string', description: 'glob 模式', required: false } } },
    { name: 'read_file', description: '读取文件内容', params: { path: { type: 'string', description: '文件路径', required: true }, encoding: { type: 'string', description: '编码', required: false } } },
    { name: 'write_file', description: '写入文件内容', params: { path: { type: 'string', description: '文件路径', required: true }, content: { type: 'string', description: '文件内容', required: true } } },
    { name: 'create_dir', description: '创建目录', params: { path: { type: 'string', description: '目录路径', required: true } } },
    { name: 'move_file', description: '移动文件', params: { from: { type: 'string', description: '源路径', required: true }, to: { type: 'string', description: '目标路径', required: true } } },
    { name: 'delete_file', description: '删除文件', params: { path: { type: 'string', description: '文件路径', required: true } } },
    { name: 'exec_command', description: '执行系统命令', params: { command: { type: 'string', description: '命令', required: true }, cwd: { type: 'string', description: '工作目录', required: false } } },
    { name: 'http_request', description: '发送 HTTP 请求', params: { url: { type: 'string', description: '请求 URL', required: true }, method: { type: 'string', description: 'HTTP 方法 (GET/POST/PUT/DELETE)', required: false }, headers: { type: 'object', description: '请求头', required: false }, body: { type: 'string', description: '请求体 (JSON 或文本)', required: false } } },
    { name: 'git', description: '执行 Git 命令', params: { command: { type: 'string', description: 'git 命令参数 (如 status/commit/log)', required: true }, cwd: { type: 'string', description: '仓库路径', required: false } } },
    { name: 'npm', description: '执行 npm 命令', params: { command: { type: 'string', description: '完整 npm 命令 (如 install/run test)', required: false }, package: { type: 'string', description: '包名简写 (如 @types/node 或 my-script)', required: false }, cwd: { type: 'string', description: '项目路径', required: false } } },
  ]
}

export async function executeTool(
  name: string,
  params: Record<string, unknown>,
  context: ToolContext
): Promise<unknown> {
  const handler = getTool(name)
  if (!handler) return { success: false, error: `未知工具: ${name}` }
  return handler(params, context)
}

export { TOOLS }
