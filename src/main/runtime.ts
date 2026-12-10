import type { BrowserWindow, WebContentsView } from 'electron'
import type { Control, LayerPayload, TabError, SuggestPayload } from '@shared/types'
import { mt } from './i18n'

export type InternalControl = 'free' | 'agent' | 'shared' | 'handoff'

export type AxRef = {
  role: string
  name: string
  backendNodeId?: number
}

export type TabRuntime = {
  id: string
  envId: string
  groupId: string | null
  kind: 'page' | 'settings' | 'market' | 'workflow' | 'downloads' | 'runs' | 'history' | 'bookmarks'
  title: string
  url: string
  favicon?: string
  loading: boolean
  progress: number
  error?: TabError
  hibernated?: boolean
  pinned?: boolean
  muted?: boolean
  audible?: boolean
  control: InternalControl
  handoffMessage: string
  userTookOver: boolean
  refs: Map<string, AxRef>
  lastTreeSignatures?: Set<string>
  lastTreeUrl?: string
  // 最后一次被切换、导航或被工具触碰的时间，闲时回收用它判断
  lastActiveAt?: number
  view?: WebContentsView
}

export type ClosedTab = { url: string; title: string; groupId: string | null }

export type Bounds = { x: number; y: number; width: number; height: number }

export type WindowRuntime = {
  envId: string
  win: BrowserWindow
  headless: boolean
  tabs: TabRuntime[]
  activeTabId: string | null
  closedStack: ClosedTab[]
  screenRecording: boolean
  screenStartedAt?: number
  lockView?: WebContentsView
  popupView?: WebContentsView
  popupOpen: boolean
  popupPayload: LayerPayload | null
  suggestPayload?: SuggestPayload
  railView?: WebContentsView
  railOpen: boolean
  railPinned: boolean
  bounds: Bounds
  // 无头窗口不加载 React 外壳，切回有头时补一次
  chromeLoaded?: boolean
}

export const windows = new Map<string, WindowRuntime>()

export let runDepth = 0
export let tookOverDuringRun = false

export function enterRun(): void {
  if (runDepth === 0) tookOverDuringRun = false
  runDepth += 1
}

export function leaveRun(): boolean {
  runDepth = Math.max(0, runDepth - 1)
  const taken = tookOverDuringRun
  if (runDepth === 0) tookOverDuringRun = false
  return taken
}

export function markUserTookOver(): void {
  if (runDepth > 0) tookOverDuringRun = true
}

export function publicControl(tab?: TabRuntime | null): Control {
  if (!tab || tab.control === 'free' || tab.control === 'shared') return 'shared'
  if (tab.control === 'handoff') return 'handoff'
  return 'agent'
}

export function findTab(tabId: string): { win: WindowRuntime; tab: TabRuntime } | undefined {
  for (const win of windows.values()) {
    const tab = win.tabs.find((item) => item.id === tabId)
    if (tab) return { win, tab }
  }
  return undefined
}

/** 给 console 事件用：从 webContents id 反查是哪套环境的哪个标签。 */
export function findTabByWebContentsId(wcId: number): TabRuntime | undefined {
  for (const win of windows.values()) {
    for (const tab of win.tabs) {
      if (tab.view?.webContents.id === wcId) return tab
    }
  }
  return undefined
}

export function activePage(win: WindowRuntime): TabRuntime | undefined {
  const active = win.tabs.find((tab) => tab.id === win.activeTabId && tab.kind === 'page')
  if (active) return active
  const pages = win.tabs.filter((tab) => tab.kind === 'page')
  if (!pages.length) return undefined
  return pages.reduce((best, cur) => ((cur.lastActiveAt ?? 0) > (best.lastActiveAt ?? 0) ? cur : best), pages[0])
}

export const bridge = {
  broadcast(_envId?: string): void {},
  layout(_envId: string): void {},
  activateTab(_tabId: string): void {},
  openTab(_envId: string, _url?: string): TabRuntime {
    throw new Error(mt('main.misc.windowNotReady'))
  },
  ensureWindow(_envId: string, _headless = false): WindowRuntime {
    throw new Error(mt('main.misc.windowNotReady'))
  },
  restoreTabView(_tab: TabRuntime): boolean {
    return false
  }
}
