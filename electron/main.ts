import { app, BrowserWindow, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { readFileSync } from 'fs'
import log from 'electron-log/main'
import { Executor, Judge, SessionManager, ISessionStore, JudgeConfig } from '../packages/agent-engine-core/src/index'
import { SqliteSessionStore } from './sqlite-session-store'
import { LearningEngine } from '../packages/agent-engine-core/src/learning/learning-engine'
import { ConfigStore } from './config-store'
import { TaskRouter } from './router/task-router'
import { Session } from '../packages/agent-engine-core/src/types'

let configStore: ConfigStore

log.initialize()
log.transports.file.level = 'info'
log.transports.console.level = 'debug'
log.transports.file.maxSize = 5 * 1024 * 1024 // 5MB rotation
log.transports.file.resolvePathFn = () => join(app.getPath('userData'), 'logs', 'agent-engine.log')

process.on('uncaughtException', (error) => {
  log.error('[Agent Engine] 未捕获异常:', error)
  app.exit(1)
})

process.on('unhandledRejection', (reason) => {
  log.error('[Agent Engine] 未处理 Promise 拒绝:', reason)
})

let mainWindow: BrowserWindow | null = null

let sessionStore: ISessionStore
let executor: Executor
let judge: Judge
let learningEngine: LearningEngine
let taskRouter: TaskRouter

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (process.env.NODE_ENV === 'development' || !app.isPackaged) {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(join(__dirname, '../dist/index.html'))
  }

  mainWindow.on('closed', () => { mainWindow = null })
}

async function initEngine() {
  configStore = new ConfigStore()

  // 判断是否首次运行（未配置 API Key）
  const savedKey = configStore.get('llmApiKey')
  const savedBaseUrl = configStore.get('llmBaseUrl')
  const sessionStorage = configStore.get('sessionStorage')

  if (!savedKey) {
    // 首次运行引导 — 通过 IPC 通知渲染进程
    mainWindow = new BrowserWindow({
      width: 480,
      height: 520,
      resizable: false,
      title: 'AgentEngine - 首次设置',
      webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
    })
    // 首次引导完成后，App 组件内检测到无配置会自动显示引导
    mainWindow.loadFile(join(__dirname, '../dist/index.html'))
    mainWindow.on('closed', () => { mainWindow = null })
    console.log('[Agent Engine] 首次运行，显示引导界面')
    return
  }

  if (savedKey) process.env.LLM_API_KEY = savedKey
  if (savedBaseUrl) process.env.LLM_BASE_URL = savedBaseUrl

  const userDataPath = app.getPath('userData')

  if (sessionStorage === 'sqlite') {
    sessionStore = new SqliteSessionStore()
    await sessionStore.init(userDataPath)
    console.log('[Agent Engine] Session 存储: SQLite (WAL 模式)')
  } else {
    sessionStore = new SessionManager()
    await sessionStore.init(userDataPath)
    console.log('[Agent Engine] Session 存储: JSON 文件')
  }

  const judgeRules = JSON.parse(readFileSync(join(__dirname, '../config/judge-rules.json'), 'utf8'))
  const judgeConfig: JudgeConfig = {
    batchThreshold: judgeRules.deterministicRules?.batchThreshold ?? 5,
    maxRetries: judgeRules.approvalTriggers?.maxRetries ?? 3,
    systemPaths: judgeRules.deterministicRules?.systemPaths ?? [],
    irreversibleActions: judgeRules.deterministicRules?.irreversibleActions ?? ['delete', 'remove', 'move', 'rm', 'rmdir', 'delete_file', 'move_file'],
  }
  judge = new Judge(null, judgeConfig)

  const patternBasePath = join(userDataPath, 'agent-engine-patterns')
  learningEngine = new LearningEngine(patternBasePath)
  await learningEngine.init()

  executor = new Executor(sessionStore, judge, learningEngine)
  taskRouter = new TaskRouter(sessionStore)

  // 自动恢复上次中断的 Session
  if (configStore.get('autoResumeOnStartup')) {
    const sessions = sessionStore.listSessions()
    const toResume = sessions
      .filter(s => s.status === 'running' || s.status === 'paused')
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    if (toResume.length > 0) {
      const last = toResume[0]
      console.log(`[Agent Engine] 自动恢复 Session: ${last.id} (${last.task})`)
      executor.execute(last.id)
    }
  }

  console.log('[Agent Engine] 初始化完成（agent-engine-core）')
}

function setupIPC() {
  ipcMain.handle('agent:createTask', async (_event, task: string) => {
    return sessionStore.createSession(task)
  })

  ipcMain.handle('agent:execute', async (_event, sessionId: string) => {
    const session = sessionStore.getSession(sessionId)
    if (!session) throw new Error('Session not found')
    executor.execute(session)
    return { status: 'started' }
  })

  ipcMain.handle('agent:getSession', async (_event, sessionId: string) => {
    return sessionStore.getSession(sessionId)
  })

  ipcMain.handle('agent:listSessions', async () => {
    return sessionStore.listSessions()
  })

  ipcMain.handle('agent:approve', async (_event, sessionId: string, stepId: string) => {
    executor.approveStep(sessionId, stepId)
    return { approved: true }
  })

  ipcMain.handle('agent:reject', async (_event, sessionId: string, stepId: string, reason?: string) => {
    executor.rejectStep(sessionId, stepId, reason)
    return { rejected: true }
  })

  ipcMain.handle('agent:pause', async (_event, sessionId: string) => {
    executor.pauseSession(sessionId)
    return { paused: true }
  })

  ipcMain.handle('agent:resume', async (_event, sessionId: string) => {
    executor.resumeSession(sessionId)
    return { resumed: true }
  })

  ipcMain.handle('agent:cancel', async (_event, sessionId: string, reason?: string) => {
    executor.cancelSession(sessionId, reason)
    return { cancelled: true }
  })

  ipcMain.handle('dialog:openFile', async (_event, options) => {
    return dialog.showOpenDialog(mainWindow!, options)
  })

  ipcMain.handle('dialog:saveFile', async (_event, options) => {
    return dialog.showSaveDialog(mainWindow!, options)
  })

  ipcMain.handle('config:getAll', async () => {
    return configStore.getAll()
  })

  ipcMain.handle('config:get', async (_event, key: string) => {
    return configStore.get(key as any)
  })

  ipcMain.handle('config:set', async (_event, updates: Record<string, unknown>) => {
    configStore.update(updates as any)
    return { success: true }
  })

  ipcMain.handle('app:reloadAfterSetup', async () => {
    // 保存配置后，关闭引导窗口，创建主窗口
    if (mainWindow) {
      mainWindow.close()
      mainWindow = null
    }
    createWindow()
    return { success: true }
  })

  ipcMain.handle('config:setJudgeRules', async (_event, rules: Partial<JudgeConfig>) => {
    // 动态更新 judge 规则，重启后由 judge-rules.json 持久化
    const merged: JudgeConfig = {
      batchThreshold: rules.batchThreshold ?? judgeConfig.batchThreshold,
      maxRetries: rules.maxRetries ?? judgeConfig.maxRetries,
      systemPaths: rules.systemPaths ?? judgeConfig.systemPaths,
      irreversibleActions: rules.irreversibleActions ?? judgeConfig.irreversibleActions,
    }
    judge = new Judge(null, merged)
    return { success: true }
  })

  // 引擎事件转发到渲染进程
  const engineEvents = ['stepChanged', 'needsApproval', 'completed', 'failed', 'paused', 'resumed', 'cancelled'] as const
  for (const evt of engineEvents) {
    executor.on(evt, (data: any) => {
      mainWindow?.webContents.send(`agent:${evt}`, data)
    })
  }
}

app.whenReady().then(async () => {
  await initEngine()
  setupIPC()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})