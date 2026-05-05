import { contextBridge, ipcRenderer } from 'electron'

// 暴露给渲染进程的 API
const api = {
  // Agent 引擎
  createTask: (task: string) => ipcRenderer.invoke('agent:createTask', task),
  execute: (sessionId: string) => ipcRenderer.invoke('agent:execute', sessionId),
  getSession: (sessionId: string) => ipcRenderer.invoke('agent:getSession', sessionId),
  listSessions: () => ipcRenderer.invoke('agent:listSessions'),
  approve: (sessionId: string, stepId: string) => ipcRenderer.invoke('agent:approve', sessionId, stepId),
  reject: (sessionId: string, stepId: string, reason?: string) => ipcRenderer.invoke('agent:reject', sessionId, stepId, reason),
  pause: (sessionId: string) => ipcRenderer.invoke('agent:pause', sessionId),
  resume: (sessionId: string) => ipcRenderer.invoke('agent:resume', sessionId),
  cancel: (sessionId: string, reason?: string) => ipcRenderer.invoke('agent:cancel', sessionId, reason),

  // 文件对话框
  openFileDialog: (options: Electron.OpenDialogOptions) => ipcRenderer.invoke('dialog:openFile', options),
  saveFileDialog: (options: Electron.SaveDialogOptions) => ipcRenderer.invoke('dialog:saveFile', options),

  // 配置
  getConfig: () => ipcRenderer.invoke('config:getAll'),
  setConfig: (updates: Record<string, unknown>) => ipcRenderer.invoke('config:set', updates),
  setJudgeRules: (rules: unknown) => ipcRenderer.invoke('config:setJudgeRules', rules),
  reloadAfterSetup: () => ipcRenderer.invoke('app:reloadAfterSetup'),

  // 事件监听
  onStepChanged: (callback: (data: unknown) => void) => {
    ipcRenderer.on('agent:stepChanged', (_event, data) => callback(data))
  },
  onNeedsApproval: (callback: (data: unknown) => void) => {
    ipcRenderer.on('agent:needsApproval', (_event, data) => callback(data))
  },
  onCompleted: (callback: (data: unknown) => void) => {
    ipcRenderer.on('agent:completed', (_event, data) => callback(data))
  },
  onFailed: (callback: (data: unknown) => void) => {
    ipcRenderer.on('agent:failed', (_event, data) => callback(data))
  },

  // 移除监听
  removeAllListeners: (channel: string) => {
    ipcRenderer.removeAllListeners(channel)
  }
}

contextBridge.exposeInMainWorld('agentAPI', api)

// 类型声明
export type AgentAPI = typeof api