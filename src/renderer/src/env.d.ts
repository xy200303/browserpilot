/// <reference types="vite/client" />
import type { GridRenderRequest } from '../../shared/grid'
import type {
  ArtifactPreview,
  HistoryEntry,
  LayerPayload,
  PasswordEntry,
  Settings,
  SuggestPayload,
  ToolSchemaMeta,
  UiState,
  WorkflowArtifact,
  WorkflowLogEntry,
  WorkflowParam,
  WorkflowRunResult,
  WorkflowRunTarget,
  WorkflowTargetMode
} from '../../shared/types'

type RunLog = {
  id: string
  workflowId: string
  at: number
  ok: boolean
  cancelled?: boolean
  durationMs?: number
  targetUrl?: string
  node?: string
  title?: string
  error?: string
  screenshot?: string
  outputs?: Record<string, unknown>
  files?: string[]
  artifacts?: WorkflowArtifact[]
  logs?: WorkflowLogEntry[]
}

export type BrowserApi = {
  getState: () => Promise<UiState | null>
  onState: (callback: (state: UiState) => void) => () => void
  onFocusAddress: (callback: () => void) => () => void
  onOpenFind: (callback: () => void) => () => void
  onCloseFind: (callback: () => void) => () => void
  onBuiltinReload: (callback: (tabId: string) => void) => () => void
  setBounds: (bounds: { x: number; y: number; width: number; height: number }) => Promise<void>
  navigate: (url: string) => Promise<void>
  back: () => Promise<void>
  forward: () => Promise<void>
  reload: () => Promise<void>
  stop: () => Promise<void>
  newTab: () => Promise<void>
  closeTab: (tabId: string) => Promise<void>
  openTabBelow: (tabId: string) => Promise<void>
  duplicateTab: (tabId: string) => Promise<void>
  reloadTab: (tabId: string) => Promise<void>
  muteTab: (tabId: string) => Promise<void>
  closeOtherTabs: (tabId: string) => Promise<void>
  closeTabsBelow: (tabId: string) => Promise<void>
  restoreTab: () => Promise<void>
  devtoolsTab: (tabId: string) => Promise<void>
  activateTab: (tabId: string) => Promise<void>
  pinTab: (tabId: string) => Promise<void>
  copyTab: (tabId: string) => Promise<void>
  copyEnv: () => Promise<void>
  copyConnectPrompt: () => Promise<{ copied: boolean; url: string; file: string; cliPath: string }>
  createEnv: (input: { name?: string; remark?: string }) => Promise<unknown>
  openEnv: (envId: string) => Promise<unknown>
  updateEnv: (input: { env: string; name?: string; remark?: string }) => Promise<unknown>
  deleteEnv: (envId: string) => Promise<unknown>
  devtools: () => Promise<void>
  toggleScreen: () => Promise<unknown>
  openSettings: () => Promise<void>
  openDownload: (id: string) => Promise<void>
  showDownload: (id: string) => Promise<void>
  clearDownloads: () => Promise<void>
  pauseDownload: (id: string) => Promise<void>
  resumeDownload: (id: string) => Promise<void>
  cancelDownload: (id: string) => Promise<void>
  retryDownload: (id: string) => Promise<void>
  copyDownloadLink: (id: string) => Promise<void>
  openDownloads: () => Promise<void>
  openRuns: () => Promise<void>
  openHistoryPage: () => Promise<void>
  listHistory: () => Promise<HistoryEntry[]>
  deleteHistory: (id: string) => Promise<void>
  clearHistory: () => Promise<void>
  openHistory: (url: string) => Promise<void>
  updateSuggestions: (payload: SuggestPayload) => void
  hideSuggestions: () => void
  pickSuggestion: (key: string) => void
  toggleSuggestFilter: (key: 'history' | 'bookmarks' | 'tabs') => void
  onSuggestData: (callback: (payload: SuggestPayload) => void) => () => void
  onSuggestHide: (callback: () => void) => () => void
  onSuggestFilter: (callback: (key: 'history' | 'bookmarks' | 'tabs') => void) => () => void
  openBookmarksPage: () => Promise<void>
  toggleBookmark: () => Promise<{ bookmarked: boolean }>
  deleteBookmark: (id: string) => Promise<void>
  clearBookmarks: () => Promise<void>
  openBookmark: (url: string) => Promise<void>
  openTabSearch: () => Promise<void>
  listPasswords: () => Promise<PasswordEntry[]>
  passwordStorageStatus: () => Promise<{ available: boolean; secure: boolean; backend?: string }>
  revealPassword: (id: string) => Promise<{ origin: string; username: string; password: string; locked: boolean } | null>
  deletePassword: (id: string) => Promise<{ ok: boolean }>
  clearPasswords: () => Promise<{ ok: boolean }>
  hibernateTab: (tabId: string) => Promise<{ ok: boolean }>
  hibernateOtherTabs: () => Promise<{ count: number }>
  clearData: (options: { history?: boolean; cookies?: boolean; cache?: boolean }) => Promise<{ ok: boolean }>
  dataUsage: () => Promise<Record<string, number> | null>
  pruneData: () => Promise<{ files: number; bytes: number }>
  revokePermission: (id: string) => Promise<void>
  clearPermissions: () => Promise<void>
  openWorkflowRuns: (id: string) => Promise<void>
  createGroup: (input: { name: string; color?: string }) => Promise<unknown>
  assignGroup: (input: { tabId: string; groupId?: string | null }) => Promise<unknown>
  updateSettings: (patch: Partial<Settings>) => Promise<void>
  pickDownloadDir: () => Promise<{ canceled: boolean; dir?: string }>
  exportWorkflow: (id: string) => Promise<{ canceled: boolean; path?: string; name?: string }>
  importWorkflow: () => Promise<{ canceled: boolean; workflow?: string; name?: string }>
  createWorkflow: (baseName?: string) => Promise<{ id: string; slug: string; name: string }>
  deleteWorkflow: (id: string) => Promise<{ id: string; slug?: string; name: string }>
  openWorkflow: (id: string) => Promise<void>
  listRuns: (id?: string) => Promise<RunLog[]>
  openMarket: () => Promise<void>
  listMarket: () => Promise<{ items: { slug: string; name: string; description: string; author: string; category: string; site: string; icon: string; file: string }[]; source: string }>
  installMarket: (input: { file?: string; url?: string; slug?: string }) => Promise<{ workflow: string; name: string }>
  runWorkflow: (input: {
    workflow: string
    inputs?: Record<string, string>
    target?: WorkflowRunTarget
  }) => Promise<WorkflowRunResult>
  cancelWorkflow: (input?: { runId?: string; workflowId?: string; tabId?: string }) => Promise<{ cancelled: number }>
  previewArtifact: (filePath: string) => Promise<ArtifactPreview>
  openArtifact: (filePath: string) => Promise<{ ok: boolean; error?: string }>
  showArtifact: (filePath: string) => Promise<{ ok: boolean }>
  copyAgentPrompt: (id: string) => Promise<{ copied: boolean }>
  updateWorkflow: (input: {
    workflow: string
    code?: string
    description?: string
    rename?: string
    matches?: string[]
    targetMode?: WorkflowTargetMode
    params?: WorkflowParam[]
  }) => Promise<void>
  listToolSchemas: () => Promise<ToolSchemaMeta[]>
  buildToolSnippet: (input: { tool: string; args?: Record<string, unknown> }) => Promise<{ code: string }>
  find: (text: string) => Promise<void>
  stopFind: () => Promise<void>
  onScreenStart: (callback: () => void) => () => void
  onScreenStop: (callback: () => void) => () => void
  screenReady: () => Promise<void>
  screenFailed: (message: string) => Promise<void>
  saveScreen: (data: Uint8Array, mime: string) => Promise<string>
  appendScreen: (data: Uint8Array) => Promise<number>
  finishScreen: (mime: string) => Promise<string>
  minimize: () => Promise<void>
  toggleMaximize: () => Promise<void>
  closeWindow: () => Promise<void>
  openLayer: (payload: LayerPayload) => Promise<void>
  closeLayer: () => Promise<void>
  setRailOpen: (open: boolean) => Promise<void>
  toggleRailPin: () => Promise<void>
  currentLayer: () => Promise<LayerPayload | null>
  onLayer: (callback: (payload: LayerPayload) => void) => () => void
  onGridRender: (callback: (request: GridRenderRequest) => void) => () => void
  sendGridResult: (id: string, png: Uint8Array) => void
}

declare global {
  interface Window {
    browser: BrowserApi
  }
}
