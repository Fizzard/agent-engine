import { ipcMain } from 'electron'

/**
 * agent-engine 测试入口
 * 通过 IPC 调用主进程执行任务（不走 Electron UI）
 * 
 * 运行方式：
 * 1. 启动 AgentEngine GUI
 * 2. 在 DevTools Console 中执行:
 *    fetch('http://localhost:5173/api/test-run').then(r=>r.json())
 *    
 * 或者直接调用 Electron main 的 test-run 接口
 */
ipcMain.handle('test:run', async () => {
  const { LearningEngine } = require('./learning/learning-engine')
  const learningEngine = new LearningEngine()
  await learningEngine.init()
  
  // 模拟一个已完成 session，触发 pattern 抽取
  const mockSession = {
    id: 'test_001',
    task: '在 /tmp 下创建测试文件',
    status: 'completed',
    steps: [
      { id: 's1', name: '扫描目录', action: 'scan_files', status: 'success' },
      { id: 's2', name: '写文件', action: 'write_file', status: 'success' },
      { id: 's3', name: '读文件', action: 'read_file', status: 'success' }
    ],
    context: {},
    createdAt: Date.now() - 60000,
    updatedAt: Date.now()
  }
  
  await learningEngine.onTaskComplete(mockSession)
  return { success: true, message: 'Pattern extraction triggered' }
})