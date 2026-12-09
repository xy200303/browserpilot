import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react'
import i18n from './i18n'
import {
  Activity,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  Hand,
  Minus,
  Moon,
  Plus,
  Search,
  Settings,
  Square,
  TriangleAlert,
  Volume2,
  VolumeX,
  Workflow,
  X
} from 'lucide-react'
import type { TabInfo, UiState } from '../../shared/types'
import { useTranslation } from 'react-i18next'
import { workflowPage } from '../../shared/market'
import { Button } from '@/components/ui/button'
import { TipButton } from '@/components/ui/tip-button'
import { Input } from '@/components/ui/input'
import { AddressBar } from './AddressBar'
import { envAccentColor } from './theme'

// 页面按需加载：工作流编辑器带着 @xyflow（约 360KB），不该在启动时就解析
const MarketPage = lazy(() => import('./MarketPage').then((mod) => ({ default: mod.MarketPage })))
const SettingsPage = lazy(() => import('./Settings').then((mod) => ({ default: mod.SettingsPage })))
const WorkflowEditor = lazy(() => import('./Workflow').then((mod) => ({ default: mod.WorkflowEditor })))
const DownloadsPage = lazy(() => import('./DownloadsPage').then((mod) => ({ default: mod.DownloadsPage })))
const RunsPage = lazy(() => import('./RunsPage').then((mod) => ({ default: mod.RunsPage })))
const HistoryPage = lazy(() => import('./HistoryPage').then((mod) => ({ default: mod.HistoryPage })))
const BookmarksPage = lazy(() => import('./BookmarksPage').then((mod) => ({ default: mod.BookmarksPage })))

let recorder: MediaRecorder | null = null
let recordQueue: Promise<void> = Promise.resolve()
let recordMime = 'video/mp4'
let recordPreview: HTMLVideoElement | null = null

function pickMime(): string | null {
  const types = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4']
  return types.find((type) => MediaRecorder.isTypeSupported(type)) ?? null
}

function cleanupPreview(): void {
  if (recordPreview) {
    const media = recordPreview.srcObject as MediaStream | null
    media?.getTracks().forEach((track) => track.stop())
    recordPreview.srcObject = null
    recordPreview.remove()
    recordPreview = null
  }
}

export function App() {
  const [state, setState] = useState<UiState | null>(null)
  const [address, setAddress] = useState('')
  const [findOpen, setFindOpen] = useState(false)
  const [findText, setFindText] = useState('')
  const contentRef = useRef<HTMLDivElement>(null)
  const addressRef = useRef<HTMLInputElement>(null)
  const prevActiveIdRef = useRef<string | undefined>(undefined)
  const lastBoundsRef = useRef('')
  const [reloads, setReloads] = useState<Record<string, number>>({})
  const active = state?.tabs.find((tab) => tab.active)
  const bumpReload = (tabId: string): void => {
    setReloads((current) => ({ ...current, [tabId]: (current[tabId] ?? 0) + 1 }))
  }

  useEffect(() => {
    void window.browser.getState().then((next) => {
      if (next) setState(next)
    })
    const offState = window.browser.onState((next) => {
      if (!next) return
      setState(next)
    })
    const offFocus = window.browser.onFocusAddress(() => {
      addressRef.current?.focus()
      addressRef.current?.select()
    })
    const offFind = window.browser.onOpenFind(() => setFindOpen(true))
    const offClose = window.browser.onCloseFind(() => setFindOpen(false))
    const offReload = window.browser.onBuiltinReload?.((tabId) => {
      setReloads((current) => ({ ...current, [tabId]: (current[tabId] ?? 0) + 1 }))
    }) ?? (() => undefined)
    const offStart = window.browser.onScreenStart(async () => {
      try {
        if (recorder && recorder.state === 'recording') {
          recorder.stop()
        }
        cleanupPreview()
        const mime = pickMime()
        if (!mime) throw new Error(i18n.t('shell.screen.noMp4'))
        recordMime = mime
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false })
        recordPreview = document.createElement('video')
        recordPreview.srcObject = stream
        recordPreview.muted = true
        recordPreview.playsInline = true
        recordPreview.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none'
        document.body.appendChild(recordPreview)
        await recordPreview.play()
        recordQueue = Promise.resolve()
        recorder = new MediaRecorder(stream, { mimeType: mime })
        recorder.ondataavailable = (event) => {
          if (!event.data.size) return
          recordQueue = recordQueue
            .then(async () => {
              const data = new Uint8Array(await event.data.arrayBuffer())
              await window.browser.appendScreen(data)
            })
            .catch(() => undefined)
        }
        recorder.onstop = async () => {
          stream.getTracks().forEach((track) => track.stop())
          cleanupPreview()
          try {
            await recordQueue
            await window.browser.finishScreen(recordMime)
          } catch {
            /* 主进程已经把失败传给等待录屏的工具 */
          } finally {
            recorder = null
            recordQueue = Promise.resolve()
          }
        }
        recorder.start(200)
        await window.browser.screenReady()
      } catch (error) {
        const failed = recorder
        recorder = null
        recordQueue = Promise.resolve()
        failed?.stream.getTracks().forEach((track) => track.stop())
        cleanupPreview()
        const message = error instanceof Error ? error.message : i18n.t('shell.screen.notStarted')
        await window.browser.screenFailed(message)
      }
    })
    const offStop = window.browser.onScreenStop(() => {
      if (recorder && recorder.state === 'recording') {
        recorder.requestData()
        recorder.stop()
      }
    })
    return () => {
      offState()
      offFocus()
      offFind()
      offClose()
      offReload()
      offStart()
      offStop()
      if (recorder && recorder.state === 'recording') recorder.stop()
      cleanupPreview()
    }
  }, [])

  useEffect(() => {
    const tabChanged = prevActiveIdRef.current !== active?.id
    prevActiveIdRef.current = active?.id
    if (!tabChanged && document.activeElement === addressRef.current) return
    if (active?.kind === 'page') setAddress(active.url.startsWith('data:') ? '' : active.url)
    if (
      active?.kind === 'market' ||
      active?.kind === 'settings' ||
      active?.kind === 'workflow' ||
      active?.kind === 'downloads' ||
      active?.kind === 'runs' ||
      active?.kind === 'history' ||
      active?.kind === 'bookmarks'
    ) {
      setAddress('')
    }
  }, [active?.id, active?.url, active?.kind])

  useEffect(() => {
    const node = contentRef.current
    if (!node) return
    const send = (): void => {
      const rect = node.getBoundingClientRect()
      const next = {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      }
      const key = `${next.x},${next.y},${next.width},${next.height}`
      if (key === lastBoundsRef.current) return
      lastBoundsRef.current = key
      void window.browser.setBounds(next)
    }
    send()
    const observer = new ResizeObserver(send)
    observer.observe(node)
    window.addEventListener('resize', send)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', send)
    }
  }, [state?.layout, state?.railPinned, active?.kind, findOpen, state?.handoffMessage])

  if (!state) return <div className="h-full bg-bp-chrome" />

  return (
    <div className="flex h-full flex-col bg-bp-chrome text-foreground">
      <TitleRow state={state} />
      <AddressBar state={state} active={active} address={address} setAddress={setAddress} addressRef={addressRef} onReloadBuiltin={bumpReload} />
      {state.handoffMessage && <HandoffBanner message={state.handoffMessage} />}
      {findOpen && <FindBar findText={findText} setFindText={setFindText} setFindOpen={setFindOpen} />}
      <PageSurface state={state} active={active} contentRef={contentRef} reloadKey={active ? reloads[active.id] ?? 0 : 0} />
    </div>
  )
}

function HandoffBanner({ message }: { message: string }) {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-3 border-b border-amber-500/25 bg-amber-500/12 px-4 py-2 text-xs text-foreground">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-300">
        <Hand className="size-3.5" />
        {t('shell.control.handoff')}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium text-amber-950 dark:text-amber-100">{message}</span>
      <span className="hidden shrink-0 text-[11px] text-amber-800/80 sm:inline dark:text-amber-200/75">
        {t('shell.control.handoffHint')}
      </span>
    </div>
  )
}

function TabStrip({ state }: { state: UiState }) {
  const { t } = useTranslation()
  const stripRef = useRef<HTMLDivElement>(null)
  const { pinnedTabs, looseTabs, orderedTabs } = useMemo(() => {
    const pinned: TabInfo[] = []
    const loose: TabInfo[] = []
    const byGroup = new Map<string, TabInfo[]>()
    for (const tab of state.tabs) {
      if (tab.pinned) pinned.push(tab)
      else if (tab.groupId) {
        const list = byGroup.get(tab.groupId)
        if (list) list.push(tab)
        else byGroup.set(tab.groupId, [tab])
      } else loose.push(tab)
    }
    const grouped = state.groups.flatMap((group) => byGroup.get(group.id) ?? [])
    return { pinnedTabs: pinned, looseTabs: loose, orderedTabs: [...pinned, ...grouped, ...loose] }
  }, [state.tabs, state.groups])
  const [canLeft, setCanLeft] = useState(false)
  const [canRight, setCanRight] = useState(false)

  useEffect(() => {
    const el = stripRef.current
    if (!el) return
    const update = (): void => {
      setCanLeft(el.scrollLeft > 1)
      setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [])

  useEffect(() => {
    const el = stripRef.current
    if (!el) return
    setCanLeft(el.scrollLeft > 1)
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
  }, [state.tabs.length, state.groups.length])

  const scrollStrip = (delta: number): void => {
    stripRef.current?.scrollBy({ left: delta, behavior: 'smooth' })
  }

  const activeId = orderedTabs.find((tab) => tab.active)?.id ?? ''
  useEffect(() => {
    const strip = stripRef.current
    if (!strip || !activeId) return
    const raf = window.requestAnimationFrame(() => {
      const tab = strip.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      if (!tab) return
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      if (document.activeElement?.getAttribute('role') === 'tab') tab.focus()
    })
    return () => window.cancelAnimationFrame(raf)
  }, [activeId, orderedTabs.length, canLeft, canRight])

  return (
    <div className="flex min-w-0 shrink items-end gap-0.5">
      {canLeft && (
        <TipButton
          label={t('shell.tabs.scrollLeft')}
          variant="ghost"
          size="icon"
          className="no-drag mb-1 h-7 w-6 shrink-0 rounded-md text-muted-foreground hover:text-foreground"
          onClick={() => scrollStrip(-240)}
        >
          <ChevronLeft className="size-4" />
        </TipButton>
      )}
      <div
        ref={stripRef}
        role="tablist"
        className="no-drag flex min-w-0 shrink items-end gap-0.5 overflow-x-auto pt-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onKeyDown={(event) => {
          const index = orderedTabs.findIndex((tab) => tab.active)
          if (index < 0) return
          const move = (next: number): void => {
            const target = orderedTabs[(next + orderedTabs.length) % orderedTabs.length]
            if (target) void window.browser.activateTab(target.id)
          }
          if (event.key === 'ArrowRight') {
            event.preventDefault()
            move(index + 1)
          } else if (event.key === 'ArrowLeft') {
            event.preventDefault()
            move(index - 1)
          } else if (event.key === 'Home') {
            event.preventDefault()
            move(0)
          } else if (event.key === 'End') {
            event.preventDefault()
            move(orderedTabs.length - 1)
          }
        }}
        onWheel={(event) => {
          const el = stripRef.current
          if (!el || event.deltaY === 0) return
          el.scrollLeft += event.deltaY
        }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          const tabId = event.dataTransfer.getData('text/plain')
          if (tabId) void window.browser.assignGroup({ tabId, groupId: null })
        }}
      >
        {pinnedTabs.map((tab) => (
          <TabButton key={tab.id} tab={tab} compact />
        ))}
        {state.groups.map((group) => {
          const members = state.tabs.filter((tab) => tab.groupId === group.id && !tab.pinned)
          if (!members.length) return null
          return (
            <div
              key={group.id}
              className="no-drag flex min-w-0 shrink items-end gap-1 rounded-t-xl px-1.5 pt-0.5"
              style={{ backgroundColor: `${group.color}14` }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.stopPropagation()
                const tabId = event.dataTransfer.getData('text/plain')
                if (tabId) void window.browser.assignGroup({ tabId, groupId: group.id })
              }}
            >
              <span
                className="mb-1.5 inline-flex max-w-20 shrink-0 items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium"
                style={{ backgroundColor: `${group.color}24`, color: group.color }}
              >
                <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: group.color }} />
                <span className="truncate">{group.name}</span>
              </span>
              {members.map((tab) => (
                <TabButton key={tab.id} tab={tab} />
              ))}
            </div>
          )
        })}
        {looseTabs.map((tab, index) => {
          const nextTab = looseTabs[index + 1]
          const showDivider = Boolean(nextTab && !tab.active && !nextTab.active)
          return (
            <Fragment key={tab.id}>
              <TabButton tab={tab} />
              {showDivider && <span className="mx-0.5 mb-2.5 h-3.5 w-px shrink-0 bg-border/85" aria-hidden="true" />}
            </Fragment>
          )
        })}
      </div>
      {canRight && (
        <Button
          variant="ghost"
          size="icon"
          className="no-drag mb-1 h-7 w-6 shrink-0 rounded-md text-muted-foreground hover:text-foreground"
          title={t('shell.tabs.scrollRight')}
          onClick={() => scrollStrip(240)}
        >
          <ChevronRight className="size-4" />
        </Button>
      )}
      <TipButton
        label={t('shell.tabs.new')}
        variant="ghost"
        size="icon"
        className="no-drag mb-1 ml-0.5 size-7 shrink-0 rounded-full text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground"
        onClick={() => void window.browser.newTab()}
      >
        <Plus className="size-4" />
      </TipButton>
    </div>
  )
}

function WindowButtons({ maximized }: { maximized: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="no-drag flex shrink-0 items-stretch">
      <Button
        variant="ghost"
        className="h-10 w-11 rounded-none text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground"
        title={t('shell.window.minimize')}
        onClick={() => void window.browser.minimize()}
      >
        <Minus className="size-3.5" />
      </Button>
      <Button
        variant="ghost"
        className="h-10 w-11 rounded-none text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground"
        title={maximized ? t('shell.window.restore') : t('shell.window.maximize')}
        onClick={() => void window.browser.toggleMaximize()}
      >
        <Square className="size-3" />
      </Button>
      <Button
        variant="ghost"
        className="h-10 w-11 rounded-none text-muted-foreground hover:bg-destructive hover:text-white"
        title={t('shell.window.close')}
        onClick={() => void window.browser.closeWindow()}
      >
        <X className="size-4" />
      </Button>
    </div>
  )
}

function EnvNameButton({ state, className = '' }: { state: UiState; className?: string }) {
  const { t } = useTranslation()
  const accent = envAccentColor(state.envId)
  return (
    <button
      type="button"
      className={`no-drag inline-flex h-7 items-center gap-1.5 rounded-full border border-border/90 bg-bp-surface/85 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-bp-surface ${className}`}
      title={t('shell.env.editTitle')}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        const anchorX = state.layout === 'top' ? Math.round(rect.right) : Math.round(rect.left)
        void window.browser.openLayer({ kind: 'env', envId: state.envId, x: anchorX, y: Math.round(rect.bottom) })
      }}
    >
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
      <span className="truncate">{state.envName}</span>
      <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
    </button>
  )
}

function TitleRow({ state }: { state: UiState }) {
  const { t } = useTranslation()
  const buttons = <WindowButtons maximized={state.maximized} />
  if (state.layout === 'left') {
    return (
      <div className="drag flex h-10 items-center bg-bp-chrome pl-3" onDoubleClick={() => void window.browser.toggleMaximize()}>
        <EnvNameButton state={state} className="max-w-52" />
        <div className="drag h-full min-w-8 flex-1" />
        <TipButton
          label={t('menu.searchTabs')}
          variant="ghost"
          size="icon"
          className="no-drag mr-1 size-7 rounded-lg text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
          onClick={() => void window.browser.openTabSearch()}
        >
          <Search className="size-3.5" />
        </TipButton>
        {buttons}
      </div>
    )
  }
  return (
    <div className="drag flex h-10 items-end bg-bp-chrome pl-2" onDoubleClick={() => void window.browser.toggleMaximize()}>
      <TabStrip state={state} />
      <div className="drag h-full min-w-20 flex-1 shrink-0" />
      <div className="no-drag flex shrink-0 items-center gap-1.5 self-center pr-1.5">
        <TipButton
          label={t('menu.searchTabs')}
          variant="ghost"
          size="icon"
          className="size-7 rounded-full text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground"
          onClick={() => void window.browser.openTabSearch()}
        >
          <Search className="size-3.5" />
        </TipButton>
        <EnvNameButton state={state} className="max-w-36" />
        <span className="ml-0.5 h-4 w-px bg-border/85" aria-hidden="true" />
      </div>
      {buttons}
    </div>
  )
}

function FindBar({
  findText,
  setFindText,
  setFindOpen
}: {
  findText: string
  setFindText: (value: string) => void
  setFindOpen: (open: boolean) => void
}) {
  const { t } = useTranslation()
  return (
    <form
      className="flex items-center gap-2 border-b border-border bg-bp-surface px-3 py-1.5"
      onSubmit={(event) => {
        event.preventDefault()
        void window.browser.find(findText)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setFindOpen(false)
          void window.browser.stopFind()
        }
      }}
    >
      <div className="relative flex max-w-sm flex-1 items-center">
        <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
        <Input
          autoFocus
          value={findText}
          onChange={(event) => setFindText(event.target.value)}
          placeholder={t('shell.find.placeholder')}
          className="h-7 pl-8 text-xs"
        />
      </div>
      <Button type="submit" size="sm" className="h-7 px-3 text-xs">
        {t('shell.find.action')}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="ml-auto size-7"
        title={t('shell.find.close')}
        onClick={() => {
          setFindOpen(false)
          void window.browser.stopFind()
        }}
      >
        <X className="size-3.5" />
      </Button>
    </form>
  )
}

function errorTitle(error: NonNullable<TabInfo['error']>): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return i18n.t('shell.error.offline')
  if (error.code === -105) return i18n.t('shell.error.notFound')
  if (error.code === -102) return i18n.t('shell.error.refused')
  if (error.code === -118 || error.code === -7) return i18n.t('shell.error.timeout')
  if (error.code <= -200 && error.code >= -207) return i18n.t('shell.error.cert')
  return i18n.t('shell.error.generic')
}

function errorHint(code: number, description: string): string {
  if (code === -106) return i18n.t('shell.error.hint.offline')
  if (code === -105) return i18n.t('shell.error.hint.notFound')
  if (code === -102) return i18n.t('shell.error.hint.refused')
  if (code === -118 || code === -7) return i18n.t('shell.error.hint.timeout')
  if (code <= -200 && code >= -207) return i18n.t('shell.error.hint.cert')
  if (code === -21) return i18n.t('shell.error.hint.changed')
  return description || i18n.t('shell.error.hint.fallback')
}

function PageSurface({
  state,
  active,
  contentRef,
  reloadKey
}: {
  state: UiState
  active: TabInfo | undefined
  contentRef: RefObject<HTMLDivElement | null>
  reloadKey: number
}) {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-0 flex-1">
      {state.layout === 'left' && <div className={`shrink-0 bg-bp-chrome ${state.railPinned ? 'w-64' : 'w-12'}`} />}
      <div className="relative min-w-0 flex-1 bg-bp-canvas">
        <div ref={contentRef} className="absolute inset-0" />
        {active?.kind === 'page' && active.error && (
          <div className="absolute inset-0 z-10 grid place-items-center overflow-auto bg-bp-canvas px-6">
            <div className="w-full max-w-md rounded-2xl border border-border bg-bp-surface p-6 text-center">
              <div className="mx-auto grid size-11 place-items-center rounded-xl bg-destructive/10 text-destructive">
                <TriangleAlert className="size-5" />
              </div>
              <h1 className="mt-4 text-base font-semibold text-foreground">{errorTitle(active.error)}</h1>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{errorHint(active.error.code, active.error.description)}</p>
              <div className="mt-4 break-all rounded-lg border border-border/70 bg-bp-canvas px-3 py-2 font-mono text-[11px] text-muted-foreground">
                {active.error.url}
              </div>
              <div className="mt-2 font-mono text-[11px] text-muted-foreground/80">{t('shell.error.code', { code: active.error.code })}</div>
              <div className="mt-5 flex justify-center gap-2">
                <Button type="button" size="sm" onClick={() => void window.browser.reload()}>
                  {t('shell.error.retry')}
                </Button>
                {state.canBack && (
                  <Button type="button" size="sm" variant="outline" onClick={() => void window.browser.back()}>
                    {t('shell.error.back')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
        <Suspense fallback={null}>
          {active?.kind === 'market' && (
            <div className="absolute inset-0 overflow-hidden bg-bp-canvas">
              <MarketPage key={reloadKey} state={state} />
            </div>
          )}
          {active?.kind === 'downloads' && (
            <div className="absolute inset-0 overflow-hidden bg-bp-canvas">
              <DownloadsPage key={reloadKey} state={state} />
            </div>
          )}
          {active?.kind === 'runs' && (
            <div className="absolute inset-0 overflow-hidden bg-bp-canvas">
              <RunsPage key={reloadKey} state={state} tabUrl={active.url} />
            </div>
          )}
          {active?.kind === 'history' && (
            <div className="absolute inset-0 overflow-hidden bg-bp-canvas">
              <HistoryPage key={reloadKey} />
            </div>
          )}
          {active?.kind === 'bookmarks' && (
            <div className="absolute inset-0 overflow-hidden bg-bp-canvas">
              <BookmarksPage key={reloadKey} state={state} />
            </div>
          )}
          {active?.kind === 'settings' && (
            <div className="absolute inset-0 overflow-hidden bg-bp-canvas">
              <SettingsPage key={reloadKey} state={state} />
            </div>
          )}
          {active?.kind === 'workflow' && (
            <div className="absolute inset-0 flex overflow-hidden bg-bp-canvas p-3">
              <div className="min-h-0 min-w-0 flex-1">
                <WorkflowPage key={reloadKey} state={state} tab={active} />
              </div>
            </div>
          )}
        </Suspense>
      </div>
    </div>
  )
}

function WorkflowPage({ state, tab }: { state: UiState; tab: TabInfo }) {
  const { t } = useTranslation()
  const workflow = state.workflows.find((item) => workflowPage(item.id) === tab.url)
  if (!workflow) {
    return (
      <div className="grid content-start gap-3 p-4">
        <p className="text-sm text-muted-foreground">{t('shell.workflow.missing')}</p>
        <div>
          <Button type="button" size="sm" onClick={() => void window.browser.closeTab(tab.id)}>
            {t('shell.common.close')}
          </Button>
        </div>
      </div>
    )
  }
  return <WorkflowEditor workflow={workflow} state={state} onBack={() => void window.browser.closeTab(tab.id)} />
}

export function TabGlyph({ tab }: { tab: TabInfo }) {
  const [broken, setBroken] = useState(false)
  if (tab.kind === 'settings') return <Settings className="size-3.5 shrink-0 text-muted-foreground" />
  if (tab.kind === 'market' || tab.kind === 'workflow') return <Workflow className="size-3.5 shrink-0 text-bp-agent" />
  if (tab.kind === 'downloads') return <Download className="size-3.5 shrink-0 text-muted-foreground" />
  if (tab.kind === 'runs') return <Activity className="size-3.5 shrink-0 text-muted-foreground" />
  if (tab.kind === 'history') return <Clock3 className="size-3.5 shrink-0 text-muted-foreground" />
  if (tab.kind === 'bookmarks') return <Bookmark className="size-3.5 shrink-0 text-amber-500" />
  if (tab.hibernated) return <Moon className="size-3.5 shrink-0 text-muted-foreground/70" />
  if (tab.favicon && !broken) {
    return <img key={tab.favicon} src={tab.favicon} alt="" className="size-4 shrink-0 rounded-[4px] object-cover" onError={() => setBroken(true)} />
  }
  return (
    <span className="grid size-4 shrink-0 place-items-center rounded-[4px] bg-secondary text-[10px] font-medium text-secondary-foreground">
      {(tab.title || i18n.t('shell.tabs.untitledShort')).slice(0, 1)}
    </span>
  )
}

function TabButton({ tab, compact }: { tab: TabInfo; compact?: boolean }) {
  const { t } = useTranslation()
  const openMenu = (event: MouseEvent<HTMLElement>): void => {
    event.preventDefault()
    const rect = event.currentTarget.getBoundingClientRect()
    void window.browser.openLayer({
      kind: 'context',
      x: Math.round(rect.left),
      y: Math.round(rect.bottom),
      tab
    })
  }
  const isAgent = tab.control === 'agent'
  const isHandoff = tab.control === 'handoff'

  return (
    <div
      draggable
      role="tab"
      aria-selected={tab.active}
      tabIndex={tab.active ? 0 : -1}
      className={`group no-drag relative flex cursor-default select-none items-center gap-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        compact
          ? 'w-10 shrink-0 justify-center px-0'
          : tab.active
            ? 'w-48 max-w-52 min-w-[112px] shrink px-2.5'
            : 'w-44 max-w-48 min-w-[56px] shrink px-2 group-hover:pr-6'
      } ${
        tab.active
          ? 'h-[34px] rounded-t-[10px] border-x border-t border-border/85 bg-bp-surface text-foreground'
          : 'mb-1 h-7 rounded-lg text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground'
      }`}
      onMouseDown={(event) => {
        if (event.button !== 0) return
        if (!tab.active) void window.browser.activateTab(tab.id)
      }}
      onClick={(event) => {
        if (event.detail === 0 && !tab.active) void window.browser.activateTab(tab.id)
      }}
      onAuxClick={(event) => {
        if (event.button !== 1) return
        event.preventDefault()
        void window.browser.closeTab(tab.id)
      }}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', tab.id)
        event.dataTransfer.effectAllowed = 'move'
      }}
      onDoubleClick={(event) => event.stopPropagation()}
      onContextMenu={openMenu}
    >
      {tab.audible ? (
        <button
          type="button"
          className="grid size-4 shrink-0 place-items-center text-muted-foreground hover:text-foreground"
          title={tab.muted ? t('shell.tabs.unmute') : t('shell.tabs.mute')}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            void window.browser.muteTab(tab.id)
          }}
        >
          {tab.muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5 text-bp-agent" />}
        </button>
      ) : (
        <TabGlyph tab={tab} />
      )}
      {!compact && (
        <span className="min-w-0 flex-1 truncate text-left text-[12.5px] font-medium">
          {tab.title || t('shell.tabs.untitled')}
        </span>
      )}
      {(isAgent || isHandoff) && (
        <span
          title={isAgent ? t('shell.control.agent') : t('shell.control.handoff')}
          className={`bp-pulse size-2 shrink-0 rounded-full ${isAgent ? 'bg-bp-agent' : 'bg-bp-handoff'}`}
        />
      )}
      {!compact && (
        <button
          type="button"
          title={t('shell.tabs.close')}
          className={`grid size-5 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-foreground/10 hover:text-foreground ${
            tab.active
              ? 'opacity-80 hover:opacity-100'
              : 'absolute right-1 hidden group-hover:grid'
          }`}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            void window.browser.closeTab(tab.id)
          }}
        >
          <X className="size-3" />
        </button>
      )}
    </div>
  )
}
