import { contextBridge, ipcRenderer } from 'electron'
import type { GridRenderRequest } from '../shared/grid'
import type {
  ArtifactPreview,
  HistoryEntry,
  LayerPayload,
  PasswordEntry,
  Settings,
  SuggestPayload,
  ToolSchemaMeta,
  UiState,
  WorkflowParam,
  WorkflowRunResult,
  WorkflowRunTarget,
  WorkflowTargetMode
} from '../shared/types'

const api = {
  getState: (): Promise<UiState | null> => ipcRenderer.invoke('state:get'),
  onState: (callback: (state: UiState) => void): (() => void) => {
    const listener = (_event: unknown, state: UiState): void => callback(state)
    ipcRenderer.on('state', listener)
    return () => ipcRenderer.removeListener('state', listener)
  },
  onFocusAddress: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('focus-address', listener)
    return () => ipcRenderer.removeListener('focus-address', listener)
  },
  onOpenFind: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('open-find', listener)
    return () => ipcRenderer.removeListener('open-find', listener)
  },
  onCloseFind: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('close-find', listener)
    return () => ipcRenderer.removeListener('close-find', listener)
  },
  onBuiltinReload: (callback: (tabId: string) => void): (() => void) => {
    const listener = (_event: unknown, tabId: string): void => callback(tabId)
    ipcRenderer.on('builtin-reload', listener)
    return () => ipcRenderer.removeListener('builtin-reload', listener)
  },
  setBounds: (bounds: { x: number; y: number; width: number; height: number }): Promise<void> => ipcRenderer.invoke('bounds:set', bounds),
  navigate: (url: string): Promise<void> => ipcRenderer.invoke('chrome:navigate', url),
  back: (): Promise<void> => ipcRenderer.invoke('chrome:back'),
  forward: (): Promise<void> => ipcRenderer.invoke('chrome:forward'),
  reload: (): Promise<void> => ipcRenderer.invoke('chrome:reload'),
  stop: (): Promise<void> => ipcRenderer.invoke('chrome:stop'),
  newTab: (): Promise<void> => ipcRenderer.invoke('tab:new'),
  closeTab: (tabId: string): Promise<void> => ipcRenderer.invoke('tab:close', tabId),
  openTabBelow: (tabId: string): Promise<void> => ipcRenderer.invoke('tab:below', tabId),
  duplicateTab: (tabId: string): Promise<void> => ipcRenderer.invoke('tab:duplicate', tabId),
  reloadTab: (tabId: string): Promise<void> => ipcRenderer.invoke('tab:reload', tabId),
  muteTab: (tabId: string): Promise<void> => ipcRenderer.invoke('tab:mute', tabId),
  closeOtherTabs: (tabId: string): Promise<void> => ipcRenderer.invoke('tab:closeOthers', tabId),
  closeTabsBelow: (tabId: string): Promise<void> => ipcRenderer.invoke('tab:closeBelow', tabId),
  restoreTab: (): Promise<void> => ipcRenderer.invoke('tab:restore'),
  devtoolsTab: (tabId: string): Promise<void> => ipcRenderer.invoke('tab:devtools', tabId),
  activateTab: (tabId: string): Promise<void> => ipcRenderer.invoke('tab:activate', tabId),
  pinTab: (tabId: string): Promise<void> => ipcRenderer.invoke('tab:pin', tabId),
  copyTab: (tabId: string): Promise<void> => ipcRenderer.invoke('tab:copy', tabId),
  copyEnv: (): Promise<void> => ipcRenderer.invoke('env:copy'),
  copyConnectPrompt: (): Promise<{ copied: boolean; url: string; file: string; cliPath: string }> => ipcRenderer.invoke('agent:connect'),
  createEnv: (input: { name?: string; remark?: string }): Promise<unknown> => ipcRenderer.invoke('env:create', input),
  openEnv: (envId: string): Promise<unknown> => ipcRenderer.invoke('env:open', envId),
  updateEnv: (input: { env: string; name?: string; remark?: string }): Promise<unknown> => ipcRenderer.invoke('env:update', input),
  deleteEnv: (envId: string): Promise<unknown> => ipcRenderer.invoke('env:delete', envId),
  devtools: (): Promise<void> => ipcRenderer.invoke('menu:devtools'),
  toggleScreen: (): Promise<unknown> => ipcRenderer.invoke('menu:screen'),
  openSettings: (): Promise<void> => ipcRenderer.invoke('menu:settings'),
  openDownload: (id: string): Promise<void> => ipcRenderer.invoke('downloads:open', id),
  showDownload: (id: string): Promise<void> => ipcRenderer.invoke('downloads:show', id),
  clearDownloads: (): Promise<void> => ipcRenderer.invoke('downloads:clear'),
  pauseDownload: (id: string): Promise<void> => ipcRenderer.invoke('downloads:pause', id),
  resumeDownload: (id: string): Promise<void> => ipcRenderer.invoke('downloads:resume', id),
  cancelDownload: (id: string): Promise<void> => ipcRenderer.invoke('downloads:cancel', id),
  retryDownload: (id: string): Promise<void> => ipcRenderer.invoke('downloads:retry', id),
  copyDownloadLink: (id: string): Promise<void> => ipcRenderer.invoke('downloads:copyLink', id),
  openDownloads: (): Promise<void> => ipcRenderer.invoke('menu:downloads'),
  openRuns: (): Promise<void> => ipcRenderer.invoke('menu:runs'),
  openHistoryPage: (): Promise<void> => ipcRenderer.invoke('menu:history'),
  listHistory: (): Promise<HistoryEntry[]> => ipcRenderer.invoke('history:list'),
  deleteHistory: (id: string): Promise<void> => ipcRenderer.invoke('history:delete', id),
  clearHistory: (): Promise<void> => ipcRenderer.invoke('history:clear'),
  openHistory: (url: string): Promise<void> => ipcRenderer.invoke('history:open', url),
  updateSuggestions: (payload: SuggestPayload): void => ipcRenderer.send('suggest:update', payload),
  hideSuggestions: (): void => ipcRenderer.send('suggest:hide'),
  pickSuggestion: (key: string): void => ipcRenderer.send('suggest:pick', key),
  toggleSuggestFilter: (key: 'history' | 'bookmarks' | 'tabs'): void => ipcRenderer.send('suggest:filter', key),
  onSuggestData: (callback: (payload: SuggestPayload) => void): (() => void) => {
    const listener = (_event: unknown, payload: SuggestPayload): void => callback(payload)
    ipcRenderer.on('suggest:data', listener)
    return () => ipcRenderer.removeListener('suggest:data', listener)
  },
  onSuggestHide: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('suggest:hide-ui', listener)
    return () => ipcRenderer.removeListener('suggest:hide-ui', listener)
  },
  onSuggestFilter: (callback: (key: 'history' | 'bookmarks' | 'tabs') => void): (() => void) => {
    const listener = (_event: unknown, key: 'history' | 'bookmarks' | 'tabs'): void => callback(key)
    ipcRenderer.on('suggest:filter-ui', listener)
    return () => ipcRenderer.removeListener('suggest:filter-ui', listener)
  },
  openBookmarksPage: (): Promise<void> => ipcRenderer.invoke('menu:bookmarks'),
  toggleBookmark: (): Promise<{ bookmarked: boolean }> => ipcRenderer.invoke('bookmarks:toggle'),
  deleteBookmark: (id: string): Promise<void> => ipcRenderer.invoke('bookmarks:delete', id),
  clearBookmarks: (): Promise<void> => ipcRenderer.invoke('bookmarks:clear'),
  openBookmark: (url: string): Promise<void> => ipcRenderer.invoke('bookmarks:open', url),
  listPasswords: (): Promise<PasswordEntry[]> => ipcRenderer.invoke('passwords:list'),
  passwordStorageStatus: (): Promise<{ available: boolean; secure: boolean; backend?: string }> => ipcRenderer.invoke('passwords:status'),
  revealPassword: (id: string): Promise<{ origin: string; username: string; password: string; locked: boolean } | null> => ipcRenderer.invoke('passwords:reveal', id),
  deletePassword: (id: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('passwords:delete', id),
  clearPasswords: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('passwords:clear'),
  openTabSearch: (): Promise<void> => ipcRenderer.invoke('menu:tabSearch'),
  hibernateTab: (tabId: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('tab:hibernate', tabId),
  hibernateOtherTabs: (): Promise<{ count: number }> => ipcRenderer.invoke('tab:hibernateOthers'),
  clearData: (options: { history?: boolean; cookies?: boolean; cache?: boolean }): Promise<{ ok: boolean }> => ipcRenderer.invoke('data:clear', options),
  dataUsage: (): Promise<Record<string, number> | null> => ipcRenderer.invoke('data:usage'),
  pruneData: (): Promise<{ files: number; bytes: number }> => ipcRenderer.invoke('data:prune'),
  revokePermission: (id: string): Promise<void> => ipcRenderer.invoke('permissions:revoke', id),
  clearPermissions: (): Promise<void> => ipcRenderer.invoke('permissions:clear'),
  openWorkflowRuns: (id: string): Promise<void> => ipcRenderer.invoke('workflow:runsPage', id),
  createGroup: (input: { name: string; color?: string }): Promise<unknown> => ipcRenderer.invoke('group:create', input),
  assignGroup: (input: { tabId: string; groupId?: string | null }): Promise<unknown> => ipcRenderer.invoke('group:assign', input),
  updateSettings: (patch: Partial<Settings>): Promise<void> => ipcRenderer.invoke('settings:update', patch),
  pickDownloadDir: (): Promise<{ canceled: boolean; dir?: string }> => ipcRenderer.invoke('settings:pickDownloadDir'),
  exportWorkflow: (id: string): Promise<{ canceled: boolean; path?: string; name?: string }> => ipcRenderer.invoke('workflow:export', id),
  importWorkflow: (): Promise<{ canceled: boolean; workflow?: string; name?: string }> => ipcRenderer.invoke('workflow:import'),
  createWorkflow: (baseName?: string): Promise<{ id: string; slug: string; name: string }> => ipcRenderer.invoke('workflow:create', baseName),
  deleteWorkflow: (id: string): Promise<{ id: string; slug?: string; name: string }> => ipcRenderer.invoke('workflow:delete', id),
  openWorkflow: (id: string): Promise<void> => ipcRenderer.invoke('workflow:open', id),
  listRuns: (id?: string): Promise<unknown[]> => ipcRenderer.invoke('workflow:runs', id),
  openMarket: (): Promise<void> => ipcRenderer.invoke('market:open'),
  listMarket: (): Promise<{ items: { slug: string; name: string; description: string; author: string; category: string; site: string; icon: string; file: string }[]; source: string }> => ipcRenderer.invoke('market:list'),
  installMarket: (input: { file?: string; url?: string; slug?: string }): Promise<{ workflow: string; name: string }> => ipcRenderer.invoke('market:install', input),
  runWorkflow: (input: {
    workflow: string
    inputs?: Record<string, string>
    target?: WorkflowRunTarget
  }): Promise<WorkflowRunResult> => ipcRenderer.invoke('workflow:run', input),
  cancelWorkflow: (input?: { runId?: string; workflowId?: string; tabId?: string }): Promise<{ cancelled: number }> =>
    ipcRenderer.invoke('workflow:cancel', input),
  previewArtifact: (filePath: string): Promise<ArtifactPreview> => ipcRenderer.invoke('artifact:preview', filePath),
  openArtifact: (filePath: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('artifact:open', filePath),
  showArtifact: (filePath: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('artifact:show', filePath),
  copyAgentPrompt: (id: string): Promise<{ copied: boolean }> => ipcRenderer.invoke('workflow:agent', id),
  updateWorkflow: (input: {
    workflow: string
    code?: string
    description?: string
    rename?: string
    matches?: string[]
    targetMode?: WorkflowTargetMode
    params?: WorkflowParam[]
  }): Promise<void> => ipcRenderer.invoke('workflow:update', input),
  listToolSchemas: (): Promise<ToolSchemaMeta[]> => ipcRenderer.invoke('tools:catalog'),
  buildToolSnippet: (input: { tool: string; args?: Record<string, unknown> }): Promise<{ code: string }> =>
    ipcRenderer.invoke('tools:snippet', input),
  find: (text: string): Promise<void> => ipcRenderer.invoke('find:query', text),
  stopFind: (): Promise<void> => ipcRenderer.invoke('find:stop'),
  onScreenStart: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('screen:start', listener)
    return () => ipcRenderer.removeListener('screen:start', listener)
  },
  onScreenStop: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('screen:stop', listener)
    return () => ipcRenderer.removeListener('screen:stop', listener)
  },
  screenReady: (): Promise<void> => ipcRenderer.invoke('screen:ready'),
  screenFailed: (message: string): Promise<void> => ipcRenderer.invoke('screen:failed', message),
  saveScreen: (data: Uint8Array, mime: string): Promise<string> => ipcRenderer.invoke('screen:save', { data, mime }),
  appendScreen: (data: Uint8Array): Promise<number> => ipcRenderer.invoke('screen:append', data),
  finishScreen: (mime: string): Promise<string> => ipcRenderer.invoke('screen:finish', { mime }),
  minimize: (): Promise<void> => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: (): Promise<void> => ipcRenderer.invoke('window:toggleMaximize'),
  closeWindow: (): Promise<void> => ipcRenderer.invoke('window:close'),
  openLayer: (payload: LayerPayload): Promise<void> => ipcRenderer.invoke('layer:open', payload),
  closeLayer: (): Promise<void> => ipcRenderer.invoke('layer:close'),
  setRailOpen: (open: boolean): Promise<void> => ipcRenderer.invoke('rail:open', open),
  toggleRailPin: (): Promise<void> => ipcRenderer.invoke('rail:pin', true),
  currentLayer: (): Promise<LayerPayload | null> => ipcRenderer.invoke('layer:get'),
  onLayer: (callback: (payload: LayerPayload) => void): (() => void) => {
    const listener = (_event: unknown, payload: LayerPayload): void => callback(payload)
    ipcRenderer.on('layer:show', listener)
    return () => ipcRenderer.removeListener('layer:show', listener)
  },
  onGridRender: (callback: (request: GridRenderRequest) => void): (() => void) => {
    const listener = (_event: unknown, request: GridRenderRequest): void => callback(request)
    ipcRenderer.on('grid:render', listener)
    return () => ipcRenderer.removeListener('grid:render', listener)
  },
  sendGridResult: (id: string, png: Uint8Array): void => {
    ipcRenderer.send('grid:result', { id, png })
  }
}

contextBridge.exposeInMainWorld('browser', api)

window.addEventListener('DOMContentLoaded', () => {
  const button = document.getElementById('take')
  button?.addEventListener('click', () => ipcRenderer.send('control:takeover'))
  const stopBtn = document.getElementById('stop')
  stopBtn?.addEventListener('click', () => ipcRenderer.send('workflow:stopTab'))
})

export type BrowserApi = typeof api
