import { app, BrowserWindow, clipboard, dialog, Menu, nativeTheme, WebContentsView } from 'electron'
import { appendFileSync, existsSync, writeFileSync } from 'fs'
import { basename, join } from 'path'
import { DEFAULT_ENV, type LayerPayload, type SuggestPayload } from '@shared/types'
import { createId } from './ids'
import { BOOKMARKS_PAGE, DOWNLOADS_PAGE, HISTORY_PAGE, MARKET_PAGE, RUNS_PAGE, SETTINGS_PAGE, workflowPage } from '@shared/market'
import { storage } from './services/store'
import { sessionForEnv } from './services/env-path'
import { ensureSessionNetwork, networkReady, userAgentFor, webrtcPolicyFor } from './services/network-config'
import { emit } from './services/events'
import { findWorkflow as findStoredWorkflow } from './services/workflow-store'
import {
  activePage,
  bridge,
  findTab,
  findTabByWebContentsId,
  markUserTookOver,
  runDepth,
  windows,
  type Bounds,
  type TabRuntime,
  type WindowRuntime
} from './runtime'
import {
  consumeDownloadExpectation,
  downloadBegin,
  downloadDone,
  downloadFail,
  downloadProgress,
  downloadTargetDir,
  registerSessionDownload
} from './services/DownloadService'
import { scheduleClearEnvCache } from './services/CacheService'
import { attachPassiveNetObserver, clearCaptures } from './services/NetService'
import { abortScreenRecording } from './services/screen-waiters'
import { forgetDialogs, watchDialogs } from './dialogs'
import { watchConsole, setConsoleSink } from './console-log'
import { forgetTabPageState, inspectElement, isSendingToPage, saveMedia, saveMediaInfo, sendCdp, startUrl, type ElementInfo } from './page'
import { mt } from './i18n'

const lockHtml = (): string => `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;font-family:'Inter','Segoe UI Variable Text','Segoe UI',system-ui,sans-serif;user-select:none}
.frame{position:fixed;inset:0;pointer-events:none;box-shadow:inset 0 0 0 2px rgba(37,99,235,.72),inset 0 0 22px rgba(37,99,235,.16);animation:framePulse 2.4s ease-in-out infinite}
.hud{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);display:inline-flex;align-items:center;gap:10px;padding:7px 8px 7px 14px;border-radius:999px;background:rgba(15,23,42,.88);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 12px 30px -4px rgba(15,23,42,.36),0 0 0 1px rgba(255,255,255,.12);color:#f8fafc;max-width:min(90vw,640px)}
.dot{width:8px;height:8px;border-radius:999px;background:#60a5fa;box-shadow:0 0 10px #3b82f6;animation:dotPulse 1.6s ease-in-out infinite;flex-shrink:0}
.label{font-size:12.5px;font-weight:500;letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#take,#stop{border:0;border-radius:999px;padding:5px 13px;color:#fff;font-size:12px;font-weight:600;cursor:pointer;transition:background .15s ease,transform .1s ease;white-space:nowrap;flex-shrink:0}
#take{background:#3b82f6}
#take:hover{background:#2563eb}
#stop{display:none;background:#ef4444}
#stop:hover{background:#dc2626}
#take:active,#stop:active{transform:scale(.97)}
#take:focus-visible,#stop:focus-visible{outline:2px solid #93c5fd;outline-offset:2px}
@keyframes framePulse{0%,100%{opacity:.95}50%{opacity:.52}}
@keyframes dotPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.82)}}
@media(prefers-reduced-motion:reduce){.frame,.dot{animation:none}}
</style></head><body><div class="frame" aria-hidden="true"></div><div class="hud"><span class="dot" aria-hidden="true"></span><span id="hud-label" class="label">${mt('main.lock.working')}</span><button id="take" type="button">${mt('main.lock.takeOver')}</button><button id="stop" type="button">${mt('main.lock.stop')}</button></div></body></html>`

const DEFAULT_BOUNDS: Bounds = { x: 0, y: 96, width: 1280, height: 704 }

// console 事件出口。同一标签 1 秒内重复的同一条日志直接丢掉，
// 否则一个死循环的 console.log 能瞬间把事件缓冲刷满。
const consoleSeen = new Map<string, { key: string; at: number }>()
setConsoleSink((wcId, entry) => {
  const tab = findTabByWebContentsId(wcId)
  if (!tab) return
  const key = `${entry.level}\u0000${entry.message}\u0000${entry.source ?? ''}\u0000${entry.line ?? ''}`
  const now = Date.now()
  const seen = consoleSeen.get(tab.id)
  if (seen && seen.key === key && now - seen.at < 1000) {
    seen.at = now
    return
  }
  consoleSeen.set(tab.id, { key, at: now })
  emit('page.console', {
    env: tab.envId,
    tabId: tab.id,
    payload: { level: entry.level, message: entry.message, line: entry.line, source: entry.source }
  })
})

export function headlessCount(): number {
  let count = 0
  for (const win of windows.values()) if (win.headless) count += 1
  return count
}

function windowIcon(): string | undefined {
  const packaged = join(process.resourcesPath, 'icon.png')
  const dev = join(__dirname, '../../build/icon.png')
  if (existsSync(packaged)) return packaged
  if (existsSync(dev)) return dev
  return undefined
}

const permissionReady = new Set<string>()

export function forgetPermissionReady(envId: string): void {
  permissionReady.delete(envId)
}

export function originOf(url: string): string | undefined {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'file:' ? parsed.origin : undefined
  } catch {
    return undefined
  }
}

function permissionLabel(permission: string): string {
  if (permission === 'media') return mt('main.perm.media')
  if (permission === 'geolocation') return mt('main.perm.geolocation')
  if (permission === 'notifications') return mt('main.perm.notifications')
  if (permission === 'clipboard-read') return mt('main.perm.clipboard')
  if (permission === 'display-capture') return mt('main.perm.display')
  if (permission === 'midiSysex') return mt('main.perm.midi')
  if (permission === 'pointerLock') return mt('main.perm.pointerLock')
  if (permission === 'fullscreen') return mt('main.perm.fullscreen')
  if (permission === 'openExternal') return mt('main.perm.openExternal')
  return permission
}

function configurePermissions(ses: Electron.Session, envId: string): void {
  if (permissionReady.has(envId)) return
  permissionReady.add(envId)
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const origin = originOf(details.requestingUrl || wc.getURL())
    if (!origin) {
      callback(false)
      return
    }
    const name = String(permission)
    const rule = storage.permissionFor(envId, origin, name)
    if (rule) {
      callback(rule === 'allow')
      return
    }
    const runtime = windows.get(envId)
    if (!runtime || runtime.headless) {
      callback(false)
      return
    }
    const options: Electron.MessageBoxOptions = {
      type: 'question',
      buttons: [mt('main.prompt.allow'), mt('main.prompt.deny')],
      defaultId: 1,
      cancelId: 1,
      title: mt('main.prompt.title'),
      message: mt('main.prompt.message', { origin, permission: permissionLabel(name) }),
      detail: mt('main.prompt.detail'),
      checkboxLabel: mt('main.prompt.remember'),
      checkboxChecked: true
    }
    const ask = dialog.showMessageBox(runtime.win, options)
    void ask
      .then((result) => {
        const allow = result.response === 0
        if (result.checkboxChecked) storage.setPermission({ envId, origin, permission: name, decision: allow ? 'allow' : 'deny' })
        callback(allow)
        bridge.broadcast(envId)
      })
      .catch(() => callback(false))
  })
}

export function createBrowserWindow(envId: string, headless: boolean): WindowRuntime {
  const existing = windows.get(envId)
  if (existing) {
    // 已经是目标状态就什么都不做，避免每次工具调用都把窗口 show + focus 一次
    if (existing.headless !== headless) applyHeadless(existing, headless)
    return existing
  }
  const env = storage.envs.find((item) => item.id === envId)
  if (!env) throw new Error(mt('main.err.noEnv', { id: envId }))
  const ses = sessionForEnv(envId)
  // 代理是异步下发的，先踢一脚；第一个标签的加载会等它（networkReady）
  void ensureSessionNetwork(envId)
  configurePermissions(ses, envId)
  attachPassiveNetObserver(ses)
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 860,
    minHeight: 560,
    show: false,
    title: `${env.name} · BrowserPilot`,
    icon: windowIcon(),
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0b0f17' : '#f3f5f8',
    frame: false,
    thickFrame: true,
    paintWhenInitiallyHidden: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  })
  Menu.setApplicationMenu(null)
  win.on('page-title-updated', (event) => {
    event.preventDefault()
  })
  const runtime: WindowRuntime = {
    envId,
    win,
    headless,
    tabs: [],
    activeTabId: null,
    closedStack: [],
    screenRecording: false,
    screenStartedAt: undefined,
    popupOpen: false,
    popupPayload: null,
    railOpen: false,
    railPinned: false,
    bounds: DEFAULT_BOUNDS
  }
  // 锁层、弹层、左侧栏都按需创建：无头窗口永远用不到，有头窗口也只在第一次用到时才起渲染进程
  windows.set(envId, runtime)
  win.on('close', () => {
    const pending = sessionTimers.get(envId)
    if (pending) clearTimeout(pending)
    sessionTimers.delete(envId)
    saveSessionNow(runtime)
    abortScreenRecording(envId)
    for (const tab of runtime.tabs) {
      consoleSeen.delete(tab.id)
      forgetTabPageState(tab.id)
      forgetDialogs(tab.id)
      clearCaptures(tab.id)
      try {
        tab.view?.webContents.close()
      } catch {
        /* 已经关闭 */
      }
    }
    windows.delete(envId)
    if (storage.settings.cacheCleanup === 'onClose') scheduleClearEnvCache(envId)
    bridge.broadcast()
  })
  win.on('resize', () => bridge.layout(envId))
  win.on('maximize', () => bridge.broadcast(envId))
  win.on('unmaximize', () => bridge.broadcast(envId))
  bindShortcuts(win.webContents, envId)
  // 无头窗口不加载 React 外壳：没人看，留着只是一个 80MB 的渲染进程；切回有头时再补
  if (!headless) {
    runtime.chromeLoaded = true
    void loadChrome(win).then(() => scheduleWarmLayers(runtime))
  }
  if (headless) {
    win.setOpacity(1)
  } else {
    win.show()
  }
  return runtime
}

function scheduleWarmLayers(runtime: WindowRuntime): void {
  setTimeout(() => {
    if (runtime.headless || runtime.win.isDestroyed()) return
    ensurePopupView(runtime)
    if (storage.settings.tabLayout === 'left') ensureRailView(runtime)
  }, 180)
}

async function loadChrome(win: BrowserWindow): Promise<void> {
  if (process.env.ELECTRON_RENDERER_URL) {
    await win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    await win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function loadPopup(view: WebContentsView): void {
  loadLayer(view, 'popup')
}

function loadLayer(view: WebContentsView, layer: string, extra?: Record<string, string>): void {
  const query = { layer, ...extra }
  if (process.env.ELECTRON_RENDERER_URL) {
    void view.webContents.loadURL(`${process.env.ELECTRON_RENDERER_URL}?${new URLSearchParams(query)}`)
  } else {
    void view.webContents.loadFile(join(__dirname, '../renderer/index.html'), { query })
  }
}

/** 弹层/侧栏/锁层都按需创建，无头窗口不建，省下每窗 1–3 个渲染进程。 */
function ensurePopupView(runtime: WindowRuntime): WebContentsView | undefined {
  if (runtime.headless || runtime.win.isDestroyed()) return undefined
  if (runtime.popupView) return runtime.popupView
  const view = new WebContentsView({
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      transparent: true
    }
  })
  view.setBackgroundColor('#00000000')
  view.setVisible(false)
  runtime.popupView = view
  runtime.win.contentView.addChildView(view)
  void loadPopup(view)
  view.webContents.on('did-finish-load', () => {
    if (runtime.popupOpen && runtime.popupPayload) view.webContents.send('layer:show', runtime.popupPayload)
    if (runtime.popupPayload?.kind === 'suggest' && runtime.suggestPayload) {
      view.webContents.send('suggest:data', runtime.suggestPayload)
    }
  })
  return view
}

function ensureRailView(runtime: WindowRuntime): WebContentsView | undefined {
  if (runtime.headless || runtime.win.isDestroyed()) return undefined
  if (runtime.railView) return runtime.railView
  const view = new WebContentsView({
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      transparent: true
    }
  })
  view.setBackgroundColor('#00000000')
  view.setVisible(false)
  runtime.railView = view
  runtime.win.contentView.addChildView(view)
  void loadLayer(view, 'rail')
  view.webContents.on('did-finish-load', () => bindShortcuts(view.webContents, runtime.envId))
  return view
}

function ensureLockView(runtime: WindowRuntime): WebContentsView | undefined {
  if (runtime.headless || runtime.win.isDestroyed()) return undefined
  if (runtime.lockView) return runtime.lockView
  const view = new WebContentsView({
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      transparent: true
    }
  })
  view.setBackgroundColor('#00000000')
  view.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(lockHtml())}`)
  view.setVisible(false)
  runtime.lockView = view
  runtime.win.contentView.addChildView(view)
  return view
}

export function applyHeadless(runtime: WindowRuntime, headless: boolean): void {
  if (headless && !runtime.headless && headlessCount() >= storage.settings.headlessLimit) {
    throw new Error(mt('main.err.headlessLimit', { limit: storage.settings.headlessLimit }))
  }
  if (headless && headlessCount() >= storage.settings.headlessLimit && !runtime.headless) {
    throw new Error(mt('main.err.headlessLimit', { limit: storage.settings.headlessLimit }))
  }
  const previous = runtime.headless
  runtime.headless = headless
  if (headless) {
    if (!previous) runtime.win.hide()
    // 进无头就把 UI 层收掉：它们不会再显示，留着只是白占三个渲染进程
    for (const key of ['popupView', 'railView', 'lockView'] as const) {
      const view = runtime[key]
      if (!view) continue
      runtime[key] = undefined
      try {
        runtime.win.contentView.removeChildView(view)
      } catch {
        /* 已经不在树上 */
      }
      try {
        view.webContents.close()
      } catch {
        /* 已经关闭 */
      }
    }
    runtime.popupOpen = false
    runtime.popupPayload = null
  } else if (previous) {
    // 只在从无头切回有头时显示并聚焦；已经是有头窗口时不要抢焦点
    if (!runtime.chromeLoaded) {
      runtime.chromeLoaded = true
      void loadChrome(runtime.win).then(() => scheduleWarmLayers(runtime))
    } else {
      scheduleWarmLayers(runtime)
    }
    runtime.win.show()
    runtime.win.focus()
  }
  const env = storage.envs.find((item) => item.id === runtime.envId)
  if (env) runtime.win.setTitle(`${env.name} · BrowserPilot`)
}

const sessionTimers = new Map<string, ReturnType<typeof setTimeout>>()
let restoringSession = false

function sessionTabs(runtime: WindowRuntime): { url: string; title: string; groupId: string | null }[] {
  return runtime.tabs
    .filter((tab) => tab.kind === 'page' && tab.url && !tab.url.startsWith('browserpilot://'))
    .map((tab) => ({ url: tab.url, title: tab.title, groupId: tab.groupId }))
}

export function saveSessionNow(runtime: WindowRuntime): void {
  if (restoringSession) return
  const active = runtime.tabs.find((tab) => tab.id === runtime.activeTabId)
  storage.saveSession(runtime.envId, {
    tabs: sessionTabs(runtime),
    activeUrl: active?.kind === 'page' ? active.url : undefined
  })
}

function scheduleSessionSave(runtime: WindowRuntime): void {
  const old = sessionTimers.get(runtime.envId)
  if (old) clearTimeout(old)
  sessionTimers.set(
    runtime.envId,
    setTimeout(() => {
      sessionTimers.delete(runtime.envId)
      saveSessionNow(runtime)
    }, 500)
  )
}

function addHibernatedTab(runtime: WindowRuntime, item: { url: string; title: string; groupId?: string | null }): TabRuntime {
  const tab: TabRuntime = {
    id: createId('tab'),
    envId: runtime.envId,
    groupId: item.groupId ?? null,
    kind: 'page',
    title: item.title || mt('shell.tabs.untitled'),
    url: item.url,
    loading: false,
    progress: 0,
    control: 'free',
    handoffMessage: '',
    userTookOver: false,
    refs: new Map(),
    lastActiveAt: Date.now(),
    hibernated: true
  }
  runtime.tabs.push(tab)
  return tab
}

function restoreSession(runtime: WindowRuntime): boolean {
  const saved = storage.sessionFor(runtime.envId)
  const tabs = (saved?.tabs ?? [])
    .filter((item) => item && typeof item.url === 'string' && item.url && !item.url.startsWith('browserpilot://'))
    .slice(0, 20)
  if (!tabs.length) return false
  restoringSession = true
  for (const item of tabs) addHibernatedTab(runtime, item)
  const active = runtime.tabs.find((tab) => tab.kind === 'page' && tab.url === saved?.activeUrl) ?? runtime.tabs[runtime.tabs.length - 1]
  restoringSession = false
  if (active) {
    runtime.activeTabId = active.id
    active.lastActiveAt = Date.now()
    const start = (): void => {
      if (runtime.win.isDestroyed() || windows.get(runtime.envId) !== runtime) return
      if (runtime.activeTabId !== active.id) return
      activateTab(runtime, active.id, false)
    }
    // 先让外壳（React）出首帧，再起页面渲染进程；期间任何工具调用都会按需恢复
    if (runtime.headless) setTimeout(start, 0)
    else runtime.win.webContents.once('did-finish-load', () => setTimeout(start, 120))
  }
  return true
}

export function toggleBookmark(runtime: WindowRuntime, tab: TabRuntime): boolean {
  const added = storage.toggleBookmark({ envId: runtime.envId, url: tab.url, title: tab.title, favicon: tab.favicon })
  bridge.broadcast(runtime.envId)
  return added
}

export function openBookmark(runtime: WindowRuntime, url: string): void {
  const active = runtime.tabs.find((tab) => tab.id === runtime.activeTabId)
  if (active?.kind === 'page') {
    const wc = active.view?.webContents
    // 视图可能已经被休眠、崩溃或回收，这时没有 webContents，直接复用会炸
    if (!active.hibernated && wc && !wc.isDestroyed()) {
      void wc.loadURL(url).catch(() => undefined)
      return
    }
    active.hibernated = false
    active.url = url
    if (restoreTabView(active)) return
    addTab(runtime, url)
    return
  }
  addTab(runtime, url)
}

export function hibernateTab(runtime: WindowRuntime, tabId: string, quiet = false): boolean {
  const tab = runtime.tabs.find((item) => item.id === tabId)
  if (!tab || tab.kind !== 'page' || tab.hibernated || tab.id === runtime.activeTabId) return false
  const view = tab.view
  tab.view = undefined
  tab.hibernated = true
  tab.loading = false
  tab.progress = 0
  consoleSeen.delete(tab.id)
  forgetTabPageState(tab.id)
  clearCaptures(tab.id)
  if (view) {
    try {
      view.webContents.close()
    } catch {
      /* 已经关闭 */
    }
    try {
      runtime.win.contentView.removeChildView(view)
    } catch {
      /* 已经不在树上 */
    }
  }
  if (!quiet) {
    scheduleSessionSave(runtime)
    bridge.layout(runtime.envId)
    bridge.broadcast(runtime.envId)
  }
  return true
}

export function hibernateOtherTabs(runtime: WindowRuntime): number {
  let count = 0
  for (const tab of runtime.tabs) {
    if (tab.id !== runtime.activeTabId && hibernateTab(runtime, tab.id, true)) count += 1
  }
  if (count) {
    scheduleSessionSave(runtime)
    bridge.layout(runtime.envId)
    bridge.broadcast(runtime.envId)
  }
  return count
}

/** 每个窗口最多保留这么多活着页面，其余按最久未用休眠，兜住“开一上午标签”的内存。 */
const MAX_LIVE_TABS = 4

function enforceLiveTabLimit(runtime: WindowRuntime): void {
  const live = runtime.tabs.filter(
    (tab) => tab.kind === 'page' && tab.view && !tab.hibernated && tab.id !== runtime.activeTabId
  )
  const maxLive = Math.max(1, Math.min(20, Math.round(Number(storage.settings.maxLiveTabs) || MAX_LIVE_TABS)))
  const excess = live.length + 1 - maxLive
  if (excess <= 0) return
  const candidates = live
    .filter((tab) => tab.control !== 'agent' && !tab.audible)
    .sort((a, b) => (a.lastActiveAt ?? 0) - (b.lastActiveAt ?? 0))
  let count = 0
  for (const tab of candidates) {
    if (count >= excess) break
    if (hibernateTab(runtime, tab.id, true)) count += 1
  }
  if (count) console.log('[tabs] hibernate', count, 'over live limit')
}

export function enforceLiveTabLimits(): void {
  for (const runtime of windows.values()) enforceLiveTabLimit(runtime)
}

function ownMemoryMB(): number {
  return app.getAppMetrics().reduce((sum, metric) => sum + (metric.memory?.workingSetSize ?? 0), 0) / 1024
}

/** 系统内存吃紧时，主动把后台标签收掉；运行中的 Agent/有声/录屏标签不动。 */
function reapMemoryPressure(): void {
  if (runDepth > 0) return
  const mem = process.getSystemMemoryInfo()
  if (!mem.total) return
  const freeRatio = mem.free / mem.total
  const pressure = freeRatio < 0.1 || (ownMemoryMB() > 1200 && freeRatio < 0.3)
  if (!pressure) return
  for (const runtime of windows.values()) {
    if (runtime.screenRecording || runtime.win.isDestroyed()) continue
    const candidates = runtime.tabs
      .filter((tab) => tab.kind === 'page' && tab.view && !tab.hibernated && tab.id !== runtime.activeTabId)
      .filter((tab) => tab.control !== 'agent' && !tab.audible)
      .sort((a, b) => (a.lastActiveAt ?? 0) - (b.lastActiveAt ?? 0))
    let count = 0
    for (const tab of candidates) if (hibernateTab(runtime, tab.id, true)) count += 1
    if (count) {
      console.log('[memory] hibernate', count, 'tabs in', runtime.envId)
      scheduleSessionSave(runtime)
      bridge.layout(runtime.envId)
      bridge.broadcast(runtime.envId)
    }
  }
}

/**
 * 闲时回收：非活动标签休眠，最小化的窗口关掉。
 * 只用「最后一次被碰过的时间」判断，不监听真实输入；
 * 录屏、有声、被 Agent 锁定的标签，以及无头窗口，一律跳过。
 */
export function reapIdle(): void {
  const { tabHibernateMinutes, closeIdleMinutes } = storage.settings
  const now = Date.now()
  for (const runtime of windows.values()) {
    if (runtime.screenRecording || runtime.win.isDestroyed()) continue
    let slept = 0
    if (tabHibernateMinutes > 0) {
      for (const tab of runtime.tabs) {
        if (tab.kind !== 'page' || tab.hibernated || tab.id === runtime.activeTabId) continue
        if (tab.control === 'agent' || tab.audible) continue
        if (now - (tab.lastActiveAt ?? now) < tabHibernateMinutes * 60_000) continue
        if (hibernateTab(runtime, tab.id, true)) {
          slept += 1
          console.log('[idle] hibernate', tab.url)
        }
      }
      if (slept) {
        scheduleSessionSave(runtime)
        bridge.layout(runtime.envId)
        bridge.broadcast(runtime.envId)
      }
    }
    // 无头窗口本来就靠 Agent 驱动，关掉会打断后台任务
    if (closeIdleMinutes > 0 && !runtime.headless && runtime.win.isMinimized()) {
      if (runtime.tabs.some((tab) => tab.control === 'agent')) continue
      const newest = runtime.tabs.reduce((latest, tab) => Math.max(latest, tab.lastActiveAt ?? 0), 0)
      if (now - newest >= closeIdleMinutes * 60_000) {
        console.log('[idle] close window', runtime.envId)
        runtime.win.close()
      }
    }
  }
  reapMemoryPressure()
}

export function openEnvironment(envId: string, headless: boolean): WindowRuntime {
  if (headless && !windows.has(envId) && headlessCount() >= storage.settings.headlessLimit) {
    throw new Error(mt('main.err.headlessLimit', { limit: storage.settings.headlessLimit }))
  }
  const runtime = createBrowserWindow(envId, headless)
  if (runtime.tabs.length === 0) {
    if (!restoreSession(runtime)) addTab(runtime, startUrl())
  }
  applyHeadless(runtime, headless)
  bridge.layout(envId)
  bridge.broadcast(envId)
  return runtime
}

export function addTab(runtime: WindowRuntime, url?: string, groupId: string | null = null, afterId?: string | null, focus = true): TabRuntime {
  if (url === MARKET_PAGE) return openMarket(runtime)
  if (url === SETTINGS_PAGE) return openSettingsPage(runtime)
  if (url === DOWNLOADS_PAGE) return openDownloadsPage(runtime)
  if (url === RUNS_PAGE || url?.startsWith(`${RUNS_PAGE}?`)) {
    const query = url.includes('?workflow=') ? url.split('?workflow=')[1] : undefined
    return openRunsPage(runtime, query)
  }
  if (url === HISTORY_PAGE) return openHistoryPage(runtime)
  if (url === BOOKMARKS_PAGE) return openBookmarksPage(runtime)
  if (url?.startsWith('browserpilot://workflow/')) {
    return openWorkflowPage(runtime, url.slice('browserpilot://workflow/'.length))
  }
  const tab: TabRuntime = {
    id: createId('tab'),
    envId: runtime.envId,
    groupId,
    kind: 'page',
    title: mt('shell.tabs.untitled'),
    url: url || startUrl(),
    loading: true,
    progress: 0,
    control: 'free',
    handoffMessage: '',
    userTookOver: false,
    refs: new Map(),
    lastActiveAt: Date.now()
  }
  emit('tab.created', { env: runtime.envId, tabId: tab.id, payload: { url: tab.url, kind: tab.kind } })
  const ses = sessionForEnv(runtime.envId)
  const ua = userAgentFor(runtime.envId)
  ses.setUserAgent(ua.ua, ua.languages)
  const view = new WebContentsView({
    webPreferences: {
      session: ses,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
      preload: join(__dirname, '../preload/page.js')
    }
  })
  view.webContents.setUserAgent(ua.ua)
  // WebRTC 是 WebContents 级开关，只能按标签逐个下发
  view.webContents.setWebRTCIPHandlingPolicy(webrtcPolicyFor(runtime.envId))
  tab.view = view
  runtime.win.contentView.addChildView(view)
  bindPage(runtime, tab)
  if (afterId) {
    const at = runtime.tabs.findIndex((item) => item.id === afterId)
    runtime.tabs.splice(at < 0 ? runtime.tabs.length : at + 1, 0, tab)
  } else {
    runtime.tabs.push(tab)
  }
  activateTab(runtime, tab.id, focus)
  // 等代理生效再发第一个请求，否则首屏会直连出去
  void networkReady(runtime.envId).then(() => {
    if (!view.webContents.isDestroyed()) void view.webContents.loadURL(tab.url)
  })
  return tab
}

function openBuiltin(runtime: WindowRuntime, kind: 'market' | 'settings' | 'downloads' | 'runs' | 'history' | 'bookmarks', title: string, url: string): TabRuntime {
  const existing = runtime.tabs.find((tab) => tab.kind === kind)
  if (existing) {
    activateTab(runtime, existing.id)
    return existing
  }
  const tab: TabRuntime = {
    id: createId('tab'),
    envId: runtime.envId,
    groupId: null,
    kind,
    title,
    url,
    loading: false,
    progress: 0,
    control: 'free',
    handoffMessage: '',
    userTookOver: false,
    refs: new Map()
  }
  runtime.tabs.push(tab)
  activateTab(runtime, tab.id)
  return tab
}

function buildPageMenuItems(runtime: WindowRuntime, tab: TabRuntime, info: ElementInfo | null, x: number, y: number): Electron.MenuItemConstructorOptions[] {
  const items: Electron.MenuItemConstructorOptions[] = []
  // 右键菜单是在视图可能已被回收之后才组装的，取不到活着的 webContents 就直接放弃
  const wc = tab.view?.webContents
  if (!wc || wc.isDestroyed()) return items
  if (info?.href) {
    items.push({ label: mt('main.menu.openInNewTab'), click: () => addTab(runtime, info.href!) })
    items.push({ label: mt('main.menu.copyLink'), click: () => clipboard.writeText(info.href!) })
  }
  if (info?.kind === 'image' && info.src) {
    items.push({ label: mt('main.menu.viewImage'), click: () => addTab(runtime, info.src!) })
    items.push({ label: mt('main.menu.saveImageAs'), click: () => void saveMediaAs(runtime, tab, { srcURL: info.src!, mediaType: 'image', x, y }) })
    items.push({ label: mt('main.menu.copyImage'), click: () => wc.copyImageAt(x, y) })
    items.push({ label: mt('main.menu.copyImageAddress'), click: () => clipboard.writeText(info.src!) })
  }
  if ((info?.kind === 'video' || info?.kind === 'audio') && info.src) {
    items.push({
      label: info.kind === 'video' ? mt('main.menu.saveVideoAs') : mt('main.menu.saveAudioAs'),
      click: () => void saveMediaAs(runtime, tab, { srcURL: info.src!, mediaType: info.kind as 'video' | 'audio', x, y })
    })
  }
  if (info?.kind === 'input') {
    if (items.length) items.push({ type: 'separator' })
    items.push({ label: mt('main.menu.cut'), role: 'cut' })
    items.push({ label: mt('main.menu.copy'), role: 'copy' })
    items.push({ label: mt('main.menu.paste'), role: 'paste' })
  }
  if (info?.text) {
    if (items.length) items.push({ type: 'separator' })
    items.push({ label: mt('main.menu.copy'), role: 'copy' })
  }
  if (items.length) items.push({ type: 'separator' })
  items.push({
    label: mt('main.menu.inspect'),
    click: () => {
      wc.openDevTools({ mode: 'detach' })
      wc.inspectElement(x, y)
    }
  })
  items.push({
    label: mt('main.menu.nativeMenu'),
    click: () => {
      contextMenuReplayUntil = Date.now() + 1500
      void (async () => {
        await sendCdp(tab, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'right', buttons: 2, clickCount: 1, pointerType: 'mouse' })
        await sendCdp(tab, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'right', buttons: 0, clickCount: 1, pointerType: 'mouse' })
      })()
    }
  })
  return items
}

let contextMenuReplayUntil = 0
let lastContextMenuAt = 0

export function emitContextMenu(runtime: WindowRuntime, tab: TabRuntime, x: number, y: number): void {
  if (tab.control === 'agent') return
  if (Date.now() < contextMenuReplayUntil) return
  if (Date.now() - lastContextMenuAt < 300) return
  lastContextMenuAt = Date.now()
  void showPageMenu(runtime, tab, x, y)
}

async function showPageMenu(runtime: WindowRuntime, tab: TabRuntime, x: number, y: number): Promise<void> {
  const info = await inspectElement(tab, { point: { x, y } }).catch(() => null)
  const items = buildPageMenuItems(runtime, tab, info, Math.round(x), Math.round(y))
  if (!items.length) return
  Menu.buildFromTemplate(items).popup({ window: runtime.win })
}

async function saveMediaAs(runtime: WindowRuntime, tab: TabRuntime, params: { srcURL: string; mediaType: 'image' | 'video' | 'audio'; x: number; y: number }): Promise<void> {
  const urlExt = (() => {
    try {
      const ext = new URL(params.srcURL).pathname.split('.').pop() || ''
      return /^[a-z0-9]{2,5}$/i.test(ext) ? ext.toLowerCase() : ''
    } catch {
      return ''
    }
  })()
  // 视频统一出 mp4（抓轨后合并），图像按源地址扩展名
  const kind = params.mediaType === 'video' ? 'mp4' : params.mediaType === 'audio' ? urlExt || 'm4a' : urlExt || 'png'
  const labels: Record<string, string> = { mp4: mt('main.label.mp4'), m4a: mt('main.label.m4a'), mp3: mt('main.label.mp3'), png: mt('main.label.png'), jpg: mt('main.label.jpg'), jpeg: mt('main.label.jpeg'), webp: mt('main.label.webp'), gif: mt('main.label.gif'), svg: mt('main.label.svg') }
  const suggested = (() => {
    try {
      const name = decodeURIComponent(new URL(params.srcURL).pathname.split('/').pop() || '')
      if (!name) return ''
      return /\.[a-z0-9]{2,5}$/i.test(name) ? name : `${name}.${kind}`
    } catch {
      return ''
    }
  })()
  const picked = await dialog.showSaveDialog(runtime.win, {
    title: mt('main.dialog.saveAs'),
    defaultPath: suggested || undefined,
    filters: [{ name: labels[kind] || kind.toUpperCase(), extensions: [kind] }, { name: mt('main.dialog.allFiles'), extensions: ['*'] }]
  })
  if (picked.canceled || !picked.filePath) return
  const filePath = /\.[a-z0-9]{2,5}$/i.test(picked.filePath) ? picked.filePath : `${picked.filePath}.${kind}`
  try {
    if ((params.mediaType === 'image' || params.mediaType === 'video' || params.mediaType === 'audio') && params.srcURL) {
      const dlId = downloadBegin(filePath.split(/[\\/]/).pop() || suggested || params.mediaType, params.srcURL, '', 0, undefined, undefined, runtime.envId)
      try {
        const saved = await saveMediaInfo(
          tab,
          { kind: params.mediaType, tag: params.mediaType.toUpperCase(), src: params.srcURL, rect: { x: params.x, y: params.y, w: 0, h: 0 } },
          downloadTargetDir(),
          filePath,
          (received, total) => downloadProgress(dlId, received, total ?? 0)
        )
        downloadDone(dlId, saved.path)
      } catch (inner) {
        downloadFail(dlId, inner instanceof Error ? inner.message : String(inner))
        throw inner
      }
      return
    }
    await saveMedia(tab, { point: { x: params.x, y: params.y } }, downloadTargetDir(), filePath)
  } catch (error) {
    dialog.showErrorBox(mt('main.err.saveFailed'), error instanceof Error ? error.message : String(error))
  }
}

export function openMarket(runtime: WindowRuntime): TabRuntime {
  return openBuiltin(runtime, 'market', mt('address.kind.market'), MARKET_PAGE)
}

export function openSettingsPage(runtime: WindowRuntime, _section = ''): TabRuntime {
  return openBuiltin(runtime, 'settings', mt('address.kind.settings'), SETTINGS_PAGE)
}

export function openDownloadsPage(runtime: WindowRuntime): TabRuntime {
  return openBuiltin(runtime, 'downloads', mt('address.kind.downloads'), DOWNLOADS_PAGE)
}

export function openHistoryPage(runtime: WindowRuntime): TabRuntime {
  return openBuiltin(runtime, 'history', mt('address.kind.history'), HISTORY_PAGE)
}

export function openBookmarksPage(runtime: WindowRuntime): TabRuntime {
  return openBuiltin(runtime, 'bookmarks', mt('address.kind.bookmarks'), BOOKMARKS_PAGE)
}

function mountPopup(runtime: WindowRuntime, payload: LayerPayload): void {
  const view = ensurePopupView(runtime)
  if (!view) return
  runtime.popupPayload = payload
  runtime.popupOpen = true
  view.webContents.send('layer:show', payload)
  runtime.railView?.webContents.send('layer:show', payload)
  layoutWindow(runtime.envId)
}

export function closePopup(runtime: WindowRuntime): void {
  runtime.popupOpen = false
  runtime.popupPayload = null
  runtime.suggestPayload = undefined
  runtime.popupView?.webContents.send('layer:show', null)
  runtime.railView?.webContents.send('layer:show', null)
  layoutWindow(runtime.envId)
}

export function showSuggestions(runtime: WindowRuntime, payload: SuggestPayload): void {
  runtime.suggestPayload = payload
  mountPopup(runtime, { kind: 'suggest' })
  runtime.popupView?.webContents.send('suggest:data', payload)
}

export function hideSuggestions(runtime: WindowRuntime): void {
  if (runtime.popupPayload?.kind !== 'suggest') return
  closePopup(runtime)
  runtime.win.webContents.send('suggest:hide-ui')
}

export function focusTabSearch(runtime: WindowRuntime): void {
  if (!runtime.headless) showPopup(runtime, { kind: 'tabs' })
}

export function showPopup(runtime: WindowRuntime, payload: LayerPayload): void {
  runtime.suggestPayload = undefined
  mountPopup(runtime, payload)
}

export function openRunsPage(runtime: WindowRuntime, workflowId?: string): TabRuntime {
  const url = workflowId ? `${RUNS_PAGE}?workflow=${workflowId}` : RUNS_PAGE
  const existing = runtime.tabs.find((tab) => tab.kind === 'runs')
  if (existing) {
    existing.url = url
    activateTab(runtime, existing.id)
    bridge.broadcast(runtime.envId)
    return existing
  }
  return openBuiltin(runtime, 'runs', mt('address.kind.runs'), url)
}

export function openWorkflowPage(runtime: WindowRuntime, workflowId: string): TabRuntime {
  const app = findStoredWorkflow(workflowId)
  if (!app) throw new Error(mt('main.err.noWorkflow', { id: workflowId }))
  const url = workflowPage(workflowId)
  const existing = runtime.tabs.find((tab) => tab.kind === 'workflow' && tab.url === url)
  if (existing) {
    existing.title = app.meta.name
    activateTab(runtime, existing.id)
    return existing
  }
  const tab: TabRuntime = {
    id: createId('tab'),
    envId: runtime.envId,
    groupId: null,
    kind: 'workflow',
    title: app.meta.name,
    url,
    loading: false,
    progress: 0,
    control: 'free',
    handoffMessage: '',
    userTookOver: false,
    refs: new Map()
  }
  runtime.tabs.push(tab)
  activateTab(runtime, tab.id)
  return tab
}

export function activateTab(runtime: WindowRuntime, tabId: string, focus = true): void {
  const tab = runtime.tabs.find((item) => item.id === tabId)
  if (!tab) throw new Error(mt('main.err.noTab', { id: tabId }))
  const previous = runtime.tabs.find((item) => item.id === runtime.activeTabId)
  if (previous && previous.id !== tabId) previous.lastActiveAt = Date.now()
  runtime.activeTabId = tabId
  tab.lastActiveAt = Date.now()
  if (tab.kind === 'page' && tab.hibernated) {
    tab.hibernated = false
    restoreTabView(tab)
  }
  enforceLiveTabLimit(runtime)
  scheduleSessionSave(runtime)
  bridge.layout(runtime.envId)
  bridge.broadcast(runtime.envId)
  // Agent 后台操作不要每次都把窗口拽到前台，只有用户主动切换标签时才聚焦
  if (focus && !runtime.headless) runtime.win.focus()
}

export function closeWorkflowPages(workflowId: string): void {
  const url = workflowPage(workflowId)
  for (const runtime of windows.values()) {
    const ids = runtime.tabs.filter((tab) => tab.kind === 'workflow' && tab.url === url).map((tab) => tab.id)
    for (const tabId of ids) closeTab(runtime, tabId)
  }
}

export function closeTab(runtime: WindowRuntime, tabId: string): void {
  const index = runtime.tabs.findIndex((item) => item.id === tabId)
  if (index < 0) throw new Error(mt('main.err.noTab', { id: tabId }))
  const tab = runtime.tabs[index]
  if (tab.kind === 'page' && tab.url && !tab.url.startsWith('data:')) {
    runtime.closedStack.unshift({ url: tab.url, title: tab.title, groupId: tab.groupId })
    runtime.closedStack = runtime.closedStack.slice(0, 20)
  }
  if (tab.view) {
    try {
      tab.view.webContents.close()
    } catch {
      /* 已经关闭 */
    }
    try {
      runtime.win.contentView.removeChildView(tab.view)
    } catch {
      /* 已经不在树上 */
    }
  }
  consoleSeen.delete(tab.id)
  forgetTabPageState(tab.id)
  forgetDialogs(tab.id)
  clearCaptures(tab.id)
  runtime.tabs.splice(index, 1)
  if (runtime.activeTabId === tabId) {
    const next = runtime.tabs[index] ?? runtime.tabs[index - 1]
    runtime.activeTabId = next?.id ?? null
  }
  if (!runtime.tabs.some((item) => item.kind === 'page')) addTab(runtime, startUrl())
  scheduleSessionSave(runtime)
  bridge.layout(runtime.envId)
  bridge.broadcast(runtime.envId)
  emit('tab.closed', { env: runtime.envId, tabId: tab.id, payload: { url: tab.url, title: tab.title } })
}

/** 渲染进程崩溃/被销毁后，给标签重建 WebContentsView 并重新加载原地址 */
export function restoreTabView(tab: TabRuntime): boolean {
  const runtime = windows.get(tab.envId)
  if (!runtime || tab.kind !== 'page') return false
  if (tab.view?.webContents && !tab.view.webContents.isDestroyed()) return true
  tab.hibernated = false
  const old = tab.view
  const ses = sessionForEnv(runtime.envId)
  const ua = userAgentFor(runtime.envId)
  ses.setUserAgent(ua.ua, ua.languages)
  const view = new WebContentsView({
    webPreferences: {
      session: ses,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
      preload: join(__dirname, '../preload/page.js')
    }
  })
  view.webContents.setUserAgent(ua.ua)
  // WebRTC 是 WebContents 级开关，只能按标签逐个下发
  view.webContents.setWebRTCIPHandlingPolicy(webrtcPolicyFor(runtime.envId))
  tab.view = view
  if (old) {
    try {
      runtime.win.contentView.removeChildView(old)
    } catch {
      /* 已经不在树上 */
    }
  }
  runtime.win.contentView.addChildView(view)
  bindPage(runtime, tab)
  const active = runtime.activeTabId === tab.id
  view.setVisible(active)
  if (active) view.setBounds(runtime.bounds)
  void view.webContents.loadURL(tab.url)
  bridge.layout(runtime.envId)
  return true
}

export function duplicateTab(runtime: WindowRuntime, tabId: string): TabRuntime | undefined {
  const tab = runtime.tabs.find((item) => item.id === tabId && item.kind === 'page')
  if (!tab) return undefined
  return addTab(runtime, tab.url, tab.groupId, tab.id)
}

export function reloadTab(runtime: WindowRuntime, tabId: string): void {
  const tab = runtime.tabs.find((item) => item.id === tabId)
  if (!tab) return
  const wc = tab.view?.webContents
  if (wc && !wc.isDestroyed()) {
    wc.reload()
    return
  }
  if (tab.kind === 'page' && tab.hibernated) {
    tab.hibernated = false
    restoreTabView(tab)
    return
  }
  runtime.win.webContents.send('builtin-reload', tab.id)
}

export function muteTab(runtime: WindowRuntime, tabId: string): void {
  const tab = runtime.tabs.find((item) => item.id === tabId)
  const wc = tab?.view?.webContents
  if (!tab || !wc || wc.isDestroyed()) return
  tab.muted = !tab.muted
  wc.setAudioMuted(Boolean(tab.muted))
  bridge.broadcast(runtime.envId)
}

function shownOrder(runtime: WindowRuntime): TabRuntime[] {
  const pinned = runtime.tabs.filter((tab) => tab.pinned)
  const seen = new Set(pinned.map((tab) => tab.id))
  const grouped: TabRuntime[] = []
  for (const group of storage.groups.filter((item) => item.envId === runtime.envId)) {
    for (const tab of runtime.tabs) {
      if (tab.groupId === group.id && !tab.pinned && !seen.has(tab.id)) {
        grouped.push(tab)
        seen.add(tab.id)
      }
    }
  }
  const loose = runtime.tabs.filter((tab) => !seen.has(tab.id))
  return [...pinned, ...grouped, ...loose]
}

export function closeOtherTabs(runtime: WindowRuntime, tabId: string): void {
  const ids = runtime.tabs.filter((tab) => tab.id !== tabId).map((tab) => tab.id)
  for (const id of ids) {
    if (runtime.tabs.some((tab) => tab.id === id)) closeTab(runtime, id)
  }
}

export function closeTabsBelow(runtime: WindowRuntime, tabId: string): void {
  const order = shownOrder(runtime)
  const index = order.findIndex((tab) => tab.id === tabId)
  if (index < 0) return
  const ids = order.slice(index + 1).map((tab) => tab.id)
  for (const id of ids) {
    if (runtime.tabs.some((tab) => tab.id === id)) closeTab(runtime, id)
  }
}

export function restoreTab(runtime: WindowRuntime): TabRuntime | undefined {
  const closed = runtime.closedStack.shift()
  if (!closed) return undefined
  return addTab(runtime, closed.url, closed.groupId)
}

/**
 * 合并同一环境的布局请求：一次导航会连发好几个事件（start-navigation、
 * start-loading、stop-loading、navigate），每个都全量摆一遍所有标签的话，
 * 并发导航就是 O(标签数²)。合并到一帧只做一次，结果完全等价。
 */
const layoutPending = new Set<string>()
let layoutTimer: NodeJS.Timeout | null = null

export function layoutWindow(envId: string): void {
  layoutPending.add(envId)
  if (layoutTimer) return
  layoutTimer = setTimeout(() => {
    layoutTimer = null
    const ids = [...layoutPending]
    layoutPending.clear()
    for (const id of ids) layoutNow(id)
  }, 16)
  layoutTimer.unref?.()
}

/** 需要立刻生效的路径（比如窗口刚建好、要按新尺寸截图）直接调这个。 */
export function flushLayout(envId: string): void {
  layoutPending.delete(envId)
  layoutNow(envId)
}

function layoutNow(envId: string): void {
  const runtime = windows.get(envId)
  if (!runtime) return
  const active = runtime.tabs.find((tab) => tab.id === runtime.activeTabId)
  for (const tab of runtime.tabs) {
    if (!tab.view) continue
    const show = active?.id === tab.id && active.kind === 'page' && !active.error
    tab.view.setVisible(show)
    if (!tab.view.webContents.isDestroyed()) {
      // 隐藏的后台页启用节流；活跃页、Agent 控制的标签和有声页面关闭节流保持全速
      tab.view.webContents.setBackgroundThrottling(!(show || tab.control === 'agent' || Boolean(tab.audible)))
    }
    if (show) tab.view.setBounds(runtime.bounds)
  }
  placeRail(runtime)
  const needLock = Boolean(active && active.kind === 'page' && active.control === 'agent')
  const lock = needLock ? ensureLockView(runtime) : runtime.lockView
  if (lock) {
    const showLock = needLock
    lock.setVisible(showLock)
    if (showLock) {
      // Electron 44 在 Linux 上先 remove 再 add 会把视图标成 hidden（画面不刷新但输入还进得去）；
      // 只 addChildView 重排即可到最前，不要 remove。
      const children = runtime.win.contentView.children
      if (children[children.length - 1] !== lock) runtime.win.contentView.addChildView(lock)
      lock.setBounds(runtime.bounds)
    }
  }
  const popup = runtime.popupView
  if (!popup) return
  if (runtime.popupOpen) {
    const [width, height] = runtime.win.getContentSize()
    if (runtime.popupPayload?.kind === 'suggest') {
      popup.setBounds({ x: 0, y: runtime.bounds.y, width, height: Math.max(1, height - runtime.bounds.y) })
    } else {
      popup.setBounds({ x: 0, y: 0, width, height })
    }
    popup.setVisible(true)
    const children = runtime.win.contentView.children
    if (children[children.length - 1] !== popup) runtime.win.contentView.addChildView(popup)
  } else {
    popup.setVisible(false)
  }
}

const RAIL_NARROW = 48
const RAIL_WIDE = 256

function placeRail(runtime: WindowRuntime): void {
  if (storage.settings.tabLayout !== 'left' || runtime.headless) {
    runtime.railView?.setVisible(false)
    return
  }
  const rail = ensureRailView(runtime)
  if (!rail) return
  const wide = runtime.railPinned || runtime.railOpen
  const gutter = runtime.railPinned ? RAIL_WIDE : RAIL_NARROW
  rail.setBounds({
    x: Math.max(0, runtime.bounds.x - gutter),
    y: runtime.bounds.y,
    width: wide ? RAIL_WIDE : RAIL_NARROW,
    height: Math.max(0, runtime.bounds.height)
  })
  rail.setVisible(true)
  const children = runtime.win.contentView.children
  const pages = runtime.tabs.map((tab) => tab.view).filter((view): view is WebContentsView => Boolean(view))
  const railIndex = children.indexOf(rail)
  const covered = pages.some((view) => children.indexOf(view) > railIndex)
  if (covered) {
    // 同上：只重排，不 remove
    runtime.win.contentView.addChildView(rail)
  }
}

export function setBounds(envId: string, bounds: Bounds): void {
  const runtime = windows.get(envId)
  if (!runtime) return
  runtime.bounds = {
    x: Math.max(0, Math.round(bounds.x)),
    y: Math.max(0, Math.round(bounds.y)),
    width: Math.max(1, Math.round(bounds.width)),
    height: Math.max(1, Math.round(bounds.height))
  }
  layoutWindow(envId)
}

export function showAgentMask(tab: TabRuntime): void {
  tab.control = 'agent'
  tab.handoffMessage = ''
  bridge.layout(tab.envId)
  bridge.broadcast(tab.envId)
}

export function shareControl(tab: TabRuntime, byUser: boolean): void {
  tab.control = 'shared'
  tab.handoffMessage = ''
  if (byUser) {
    tab.userTookOver = true
    markUserTookOver()
  }
  bridge.layout(tab.envId)
  bridge.broadcast(tab.envId)
  emit('control.changed', { env: tab.envId, tabId: tab.id, payload: { control: 'shared', byUser } })
}

export function beginHandoff(tab: TabRuntime, message: string): void {
  tab.control = 'handoff'
  tab.handoffMessage = message
  const runtime = windows.get(tab.envId)
  if (runtime?.headless) applyHeadless(runtime, false)
  bridge.layout(tab.envId)
  bridge.broadcast(tab.envId)
  emit('control.changed', { env: tab.envId, tabId: tab.id, payload: { control: 'handoff', message } })
}

export function beginAgentAction(tab: TabRuntime): void {
  if (tab.control === 'shared') return
  showAgentMask(tab)
}

export function syncLockHud(
  runtime: WindowRuntime,
  activeRun?: { workflowName: string; stepIndex: number; totalSteps: number; nodeTitle: string }
): void {
  const lock = runtime.lockView
  if (!lock || lock.webContents.isDestroyed()) return
  const text = activeRun
    ? `${activeRun.workflowName} (${activeRun.stepIndex}/${activeRun.totalSteps} · ${activeRun.nodeTitle})`
    : mt('main.lock.working')
  const showStop = Boolean(activeRun)
  void lock.webContents
    .executeJavaScript(
      `(() => {
        const lbl = document.getElementById('hud-label');
        if (lbl) lbl.textContent = ${JSON.stringify(text)};
        const st = document.getElementById('stop');
        if (st) st.style.display = ${showStop ? "'inline-block'" : "'none'"};
      })()`
    )
    .catch(() => undefined)
}

const watchedSessions = new WeakSet<Electron.Session>()

function safePopupUrl(url: string): boolean {
  if (!url || url === 'about:blank') return true
  try {
    const protocol = new URL(url).protocol
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

function watchDownloads(ses: Electron.Session, envId: string): void {
  if (watchedSessions.has(ses)) return
  watchedSessions.add(ses)
  ses.on('will-download', (_event, item, wc) => {
    const sourceTab = wc && !wc.isDestroyed() ? findTabByWebContentsId(wc.id) : undefined
    const rawName = basename(item.getFilename() || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    const name = rawName || mt('main.placeholder.unnamedFile')
    const expected = consumeDownloadExpectation(sourceTab?.id, envId, item.getURL(), name)
    if (expected) {
      item.setSavePath(expected.targetPath)
      const dlId = registerSessionDownload(item, expected.targetPath, envId, sourceTab?.id)
      expected.bind(dlId)
      return
    }
    const dir = downloadTargetDir()
    let target = join(dir, name)
    let n = 1
    while (existsSync(target)) {
      const dot = name.lastIndexOf('.')
      target = join(dir, dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`)
      n += 1
    }
    item.setSavePath(target)
    registerSessionDownload(item, target, envId, sourceTab?.id)
  })
}

function bindPage(runtime: WindowRuntime, tab: TabRuntime): void {
  const wc = tab.view!.webContents
  watchDownloads(wc.session, runtime.envId)
  watchDialogs(wc, tab.id)
  watchConsole(wc)
  wc.on('will-prevent-unload', (event) => event.preventDefault())
  bindShortcuts(wc, runtime.envId)
  wc.on('context-menu', (_event, params) => {
    emitContextMenu(runtime, tab, params.x, params.y)
  })
  wc.setWindowOpenHandler(({ url, features, disposition, frameName }) => {
    if (!safePopupUrl(url)) return { action: 'deny' }
    // 带尺寸/名称的 window.open（登录授权、支付这类靠 window.opener 回传的）开成真正的小窗
    if (disposition === 'new-window' || disposition === 'other' || frameName || /width|height/i.test(features || '')) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 560,
          height: 720,
          autoHideMenuBar: true,
          title: mt('main.placeholder.unnamedFile'),
          webPreferences: {
            session: wc.session,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            spellcheck: false
          }
        }
      }
    }
    if (url && url !== 'about:blank') addTab(runtime, url)
    return { action: 'deny' }
  })
  wc.on('did-create-window', (child) => {
    const childWc = child.webContents
    const ua = userAgentFor(runtime.envId)
    childWc.setUserAgent(ua.ua)
    childWc.setWebRTCIPHandlingPolicy(webrtcPolicyFor(runtime.envId))
    watchDialogs(childWc, createId('popup'))
  })
  const sync = (): void => {
    tab.loading = wc.isLoading()
    if (tab.kind === 'market' || tab.kind === 'settings' || tab.kind === 'downloads' || tab.kind === 'runs') {
      tab.title = tab.kind === 'market' ? mt('address.kind.market') : tab.kind === 'settings' ? mt('address.kind.settings') : tab.kind === 'downloads' ? mt('address.kind.downloads') : mt('address.kind.runs')
      tab.url = tab.kind === 'market' ? MARKET_PAGE : tab.kind === 'settings' ? SETTINGS_PAGE : tab.kind === 'downloads' ? DOWNLOADS_PAGE : tab.url.startsWith(RUNS_PAGE) ? tab.url : RUNS_PAGE
    } else {
      tab.title = wc.getTitle() || tab.title
      tab.url = wc.getURL() || tab.url
      rememberSite(runtime.envId, tab.url)
      scheduleSessionSave(runtime)
    }
    bridge.broadcast(runtime.envId)
  }
  const rememberHistory = (): void => {
    if (tab.kind !== 'page') return
    const url = wc.getURL()
    if (!url || !recordableUrl(url)) return
    storage.addHistory({ envId: runtime.envId, url, title: wc.getTitle() || url, favicon: tab.favicon })
  }
  const setProgress = (value: number): void => {
    if (tab.progress === value) return
    tab.progress = value
    bridge.broadcast(runtime.envId)
  }
  wc.on('page-title-updated', () => {
    rememberHistory()
    sync()
    emit('tab.title', { env: runtime.envId, tabId: tab.id, payload: { title: tab.title, url: tab.url } })
  })
  wc.on('page-favicon-updated', (_event, favicons) => {
    const next = favicons[0] || ''
    if (tab.favicon === next) return
    tab.favicon = next
    bridge.broadcast(runtime.envId)
    emit('tab.favicon', { env: runtime.envId, tabId: tab.id, payload: { icons: favicons.slice(0, 4) } })
  })
  wc.on('media-started-playing', () => {
    if (tab.audible) return
    tab.audible = true
    bridge.broadcast(runtime.envId)
    emit('tab.media', { env: runtime.envId, tabId: tab.id, payload: { state: 'playing' } })
  })
  wc.on('media-paused', () => {
    if (!tab.audible) return
    tab.audible = false
    bridge.broadcast(runtime.envId)
    emit('tab.media', { env: runtime.envId, tabId: tab.id, payload: { state: 'paused' } })
  })
  wc.on('did-navigate', () => {
    tab.audible = false
    rememberHistory()
    sync()
    emit('tab.navigation', { env: runtime.envId, tabId: tab.id, payload: { phase: 'commit', url: wc.getURL() || tab.url } })
  })
  wc.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
    if (!isMainFrame || isInPlace) return
    if (tab.error) {
      tab.error = undefined
      bridge.layout(runtime.envId)
    }
    tab.progress = 8
    bridge.broadcast(runtime.envId)
    emit('tab.navigation', { env: runtime.envId, tabId: tab.id, payload: { phase: 'start', url: _url } })
  })
  wc.on('did-start-loading', () => {
    sync()
    emit('tab.loading', { env: runtime.envId, tabId: tab.id, payload: { loading: true } })
  })
  wc.on('did-stop-loading', () => {
    setProgress(100)
    sync()
    emit('tab.navigation', { env: runtime.envId, tabId: tab.id, payload: { phase: 'stop', url: wc.getURL() || tab.url } })
    emit('tab.loading', { env: runtime.envId, tabId: tab.id, payload: { loading: false } })
  })
  wc.on('dom-ready', () => setProgress(Math.max(tab.progress, 55)))
  wc.on('did-frame-finish-load', (_event, isMainFrame) => {
    if (isMainFrame) setProgress(Math.max(tab.progress, 85))
  })
  wc.on('did-finish-load', () => {
    setProgress(100)
    rememberHistory()
    sync()
  })
  wc.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return
    tab.error = { code, description, url: url || wc.getURL() || tab.url }
    if (url) tab.url = url
    tab.title = wc.getTitle() || tab.title
    tab.loading = false
    tab.progress = 0
    bridge.layout(runtime.envId)
    bridge.broadcast(runtime.envId)
    emit('tab.navigation', {
      env: runtime.envId,
      tabId: tab.id,
      payload: { phase: 'fail', url: tab.error.url, code, error: description }
    })
  })
  wc.on('did-navigate-in-page', () => {
    rememberHistory()
    sync()
  })
}

function recordableUrl(url: string): boolean {
  try {
    const protocol = new URL(url).protocol
    return protocol === 'http:' || protocol === 'https:' || protocol === 'file:'
  } catch {
    return false
  }
}

function rememberSite(envId: string, url: string): void {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return
    const host = parsed.hostname
    if (!host) return
    const env = storage.envs.find((item) => item.id === envId)
    if (!env) return
    const now = Date.now()
    const site = env.sites.find((item) => item.domain === host)
    let dirty = false
    if (site) {
      if (now - site.lastOpenedAt >= 60_000) dirty = true
      site.lastOpenedAt = now
    } else {
      env.sites.unshift({ domain: host, lastOpenedAt: now })
      env.sites = env.sites.slice(0, 100)
      dirty = true
    }
    if (dirty) storage.scheduleSaveEnvs()
  } catch {
    /* ignore data urls */
  }
}

function bindShortcuts(wc: Electron.WebContents, envId: string): void {
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || isSendingToPage()) return
    const runtime = windows.get(envId)
    if (!runtime) return
    const ctrl = input.control || input.meta
    const key = input.key.toLowerCase()
    const handled = (): void => event.preventDefault()
    if (ctrl && input.shift && key === 't') {
      restoreTab(runtime)
      handled()
      return
    }
    if (ctrl && key === 't') {
      addTab(runtime, startUrl())
      handled()
      return
    }
    if (ctrl && input.shift && key === 'k') {
      if (runtime.activeTabId) duplicateTab(runtime, runtime.activeTabId)
      handled()
      return
    }
    if (ctrl && !input.shift && key === 'm') {
      if (runtime.activeTabId) muteTab(runtime, runtime.activeTabId)
      handled()
      return
    }
    if (ctrl && input.shift && key === ',') {
      storage.settings.tabLayout = storage.settings.tabLayout === 'left' ? 'top' : 'left'
      storage.saveSettings()
      for (const item of windows.values()) bridge.layout(item.envId)
      bridge.broadcast()
      handled()
      return
    }
    if (ctrl && key === 'w') {
      if (runtime.activeTabId) closeTab(runtime, runtime.activeTabId)
      handled()
      return
    }
    if (ctrl && key === 'tab') {
      cycleTab(runtime, input.shift ? -1 : 1)
      handled()
      return
    }
    if (ctrl && key >= '1' && key <= '9') {
      const index = key === '9' ? runtime.tabs.length - 1 : Number(key) - 1
      const tab = runtime.tabs[index]
      if (tab) activateTab(runtime, tab.id)
      handled()
      return
    }
    if (ctrl && key === 'l' && !input.alt) {
      runtime.win.webContents.send('focus-address')
      handled()
      return
    }
    if (ctrl && key === 'd') {
      const page = activePage(runtime)
      if (page) toggleBookmark(runtime, page)
      handled()
      return
    }
    if (!ctrl && input.alt && key === 'd') {
      runtime.win.webContents.send('focus-address')
      handled()
      return
    }
    if (ctrl && key === 'h') {
      openHistoryPage(runtime)
      handled()
      return
    }
    if (ctrl && input.shift && key === 'a') {
      focusTabSearch(runtime)
      handled()
      return
    }
    if (ctrl && input.shift && key === 'o') {
      openBookmarksPage(runtime)
      handled()
      return
    }
    if (ctrl && key === 'f') {
      runtime.win.webContents.send('open-find')
      handled()
      return
    }
    if (ctrl && (key === '=' || key === '+')) {
      zoom(runtime, 0.1)
      handled()
      return
    }
    if (ctrl && key === '-') {
      zoom(runtime, -0.1)
      handled()
      return
    }
    if (ctrl && key === '0') {
      activePage(runtime)?.view?.webContents.setZoomFactor(1)
      handled()
      return
    }
    if (key === 'f11') {
      runtime.win.setFullScreen(!runtime.win.isFullScreen())
      handled()
      return
    }
    if (key === 'f5' || (ctrl && key === 'r')) {
      if (runtime.activeTabId) reloadTab(runtime, runtime.activeTabId)
      handled()
      return
    }
    if (key === 'escape') {
      const page = activePage(runtime)
      if (page?.view?.webContents.isLoading()) page.view.webContents.stop()
      runtime.win.webContents.send('close-find')
      handled()
      return
    }
    if (input.alt && key === 'arrowleft') {
      const nav = activePage(runtime)?.view?.webContents.navigationHistory
      if (nav?.canGoBack()) nav.goBack()
      handled()
      return
    }
    if (input.alt && key === 'arrowright') {
      const nav = activePage(runtime)?.view?.webContents.navigationHistory
      if (nav?.canGoForward()) nav.goForward()
      handled()
    }
  })
}

function cycleTab(runtime: WindowRuntime, delta: number): void {
  if (runtime.tabs.length === 0) return
  const index = runtime.tabs.findIndex((tab) => tab.id === runtime.activeTabId)
  const next = (index + delta + runtime.tabs.length) % runtime.tabs.length
  activateTab(runtime, runtime.tabs[next].id)
}

function zoom(runtime: WindowRuntime, delta: number): void {
  const wc = activePage(runtime)?.view?.webContents
  if (!wc) return
  wc.setZoomFactor(Math.min(3, Math.max(0.3, wc.getZoomFactor() + delta)))
}

export function takeoverActive(sender: Electron.WebContents): void {
  const runtime = [...windows.values()].find((item) => item.lockView?.webContents.id === sender.id || item.win.webContents.id === sender.id)
  const fromWindow = [...windows.values()].find((item) => item.win.webContents.id === sender.id)
  const host = fromWindow ?? runtime
  if (!host) return
  const tab = host.tabs.find((item) => item.id === host.activeTabId && item.control === 'agent')
    ?? host.tabs.find((item) => item.control === 'agent')
  if (tab) shareControl(tab, true)
}

export function windowFromSender(sender: Electron.WebContents): WindowRuntime | undefined {
  return [...windows.values()].find(
    (item) =>
      item.win.webContents.id === sender.id
      || item.popupView?.webContents.id === sender.id
      || item.lockView?.webContents.id === sender.id
      || item.railView?.webContents.id === sender.id
  )
}

export function resolveTab(args: { tabId?: string; env?: string }, create = false): { win: WindowRuntime; tab: TabRuntime } {
  if (args.tabId) {
    const found = findTab(args.tabId)
    if (!found) throw new Error(mt('main.err.noTab', { id: args.tabId }))
    if (found.tab.kind !== 'page') throw new Error(mt('main.err.notPage'))
    return found
  }
  const envId = args.env || DEFAULT_ENV
  const win = openEnvironment(envId, windows.get(envId)?.headless ?? false)
  let tab = activePage(win)
  if (!tab && create) tab = addTab(win, startUrl())
  if (!tab) tab = addTab(win, startUrl())
  return { win, tab }
}

export function bootDefaultWindow(): void {
  openEnvironment(DEFAULT_ENV, process.env.BROWSERPILOT_HEADLESS === '1')
}

export function pageFromSender(sender: Electron.WebContents): { runtime: WindowRuntime; tab: TabRuntime } | undefined {
  for (const runtime of windows.values()) {
    const tab = runtime.tabs.find((item) => item.view?.webContents === sender)
    if (tab) return { runtime, tab }
  }
  return undefined
}