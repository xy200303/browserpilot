import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Bot,
  Clock3,
  Download,
  Globe,
  Hand,
  Lock,
  MoreHorizontal,
  RotateCw,
  Settings,
  Star,
  Workflow,
  X
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import i18n from './i18n'
import {
  searchEngineOf,
  type AddressSuggestion,
  type HistoryEntry,
  type SuggestionFilters,
  type TabInfo,
  type UiState
} from '../../shared/types'
import { isHttpWebUrl, urlMatchesAny } from '../../shared/workflow-match'
import { SearchEngineIcon } from '@/components/SearchEngineIcon'
import { Button } from '@/components/ui/button'
import { TipButton } from '@/components/ui/tip-button'

function addressPlaceholder(active: TabInfo | undefined, engineName: string): string {
  if (active?.kind === 'market') return i18n.t('address.kind.market')
  if (active?.kind === 'settings') return i18n.t('address.kind.settings')
  if (active?.kind === 'downloads') return i18n.t('address.kind.downloads')
  if (active?.kind === 'runs') return i18n.t('address.kind.runs')
  if (active?.kind === 'history') return i18n.t('address.kind.history')
  if (active?.kind === 'bookmarks') return i18n.t('address.kind.bookmarks')
  if (active?.kind === 'workflow') return active.title
  return i18n.t('address.placeholder', { engine: engineName })
}

function LoadProgress({ tab }: { tab: TabInfo | undefined }) {
  const [width, setWidth] = useState(0)
  const loading = Boolean(tab?.loading)
  useEffect(() => {
    if (!loading) {
      setWidth((current) => (current > 0 ? 100 : 0))
      const timer = setTimeout(() => setWidth(0), 260)
      return () => clearTimeout(timer)
    }
    setWidth(Math.max(8, tab?.progress ?? 0))
    const timer = setInterval(() => {
      setWidth((current) => (current >= 90 ? current : Math.min(90, current + Math.max(1.5, (90 - current) * 0.12))))
    }, 200)
    return () => clearInterval(timer)
  }, [loading, tab?.id])

  useEffect(() => {
    if (!loading || !tab?.progress) return
    setWidth((current) => Math.max(current, tab.progress))
  }, [loading, tab?.progress])

  return (
    <div className={`nav-progress ${loading ? 'active' : ''}`} aria-hidden="true">
      <span style={{ width: `${width}%` }} />
    </div>
  )
}

type SuggestionKind = AddressSuggestion['kind']

function fuzzyMatch(text: string, query: string): { score: number; indices: number[] } | null {
  const haystack = text.toLowerCase()
  const needle = query.trim().toLowerCase()
  if (!needle) return { score: 0, indices: [] }
  let cursor = 0
  let score = 0
  let run = 0
  const indices: number[] = []
  for (const char of needle) {
    const at = haystack.indexOf(char, cursor)
    if (at < 0) return null
    const boundary = at === 0 || /[\s\-_./:?=&#]/.test(haystack[at - 1])
    const adjacent = at === cursor
    score += 1 + (boundary ? 4 : 0) + (adjacent ? 2 + run : 0)
    score -= Math.min(2, at - cursor) * 0.3
    indices.push(at)
    cursor = at + 1
    run = adjacent ? run + 1 : 0
  }
  const exact = haystack.indexOf(needle)
  if (exact >= 0) {
    score += 15
    if (exact === 0) score += 10
    else if (/[\s\-_./:?=&#]/.test(haystack[exact - 1])) score += 5
  }
  return { score, indices }
}

function scoreSuggestion(
  kind: SuggestionKind,
  title: string,
  url: string,
  query: string,
  recency: number
): { score: number; titleIndices: number[]; urlIndices: number[] } | null {
  const titleMatch = query ? fuzzyMatch(title, query) : { score: 0, indices: [] }
  const urlMatch = query ? fuzzyMatch(url, query) : { score: 0, indices: [] }
  if (query && !titleMatch && !urlMatch) return null
  const base = Math.max(titleMatch?.score ?? 0, urlMatch?.score ?? 0)
  const kindBonus = kind === 'bookmark' ? 4 : kind === 'tab' ? 2 : 0
  const age = Math.min(3, Math.max(0, ((recency - (Date.now() - 7 * 86400000)) / (7 * 86400000)) * 3))
  return { score: base + kindBonus + age, titleIndices: titleMatch?.indices ?? [], urlIndices: urlMatch?.indices ?? [] }
}

function BuiltinLeadIcon({ kind }: { kind: TabInfo['kind'] }) {
  if (kind === 'settings') return <Settings className="size-3.5 shrink-0 text-muted-foreground" />
  if (kind === 'market' || kind === 'workflow') return <Workflow className="size-3.5 shrink-0 text-bp-agent" />
  if (kind === 'downloads') return <Download className="size-3.5 shrink-0 text-muted-foreground" />
  if (kind === 'runs') return <Activity className="size-3.5 shrink-0 text-muted-foreground" />
  if (kind === 'history') return <Clock3 className="size-3.5 shrink-0 text-muted-foreground" />
  return <Bookmark className="size-3.5 shrink-0 text-amber-500" />
}

export function AddressBar({
  state,
  active,
  address,
  setAddress,
  addressRef,
  onReloadBuiltin
}: {
  state: UiState
  active: TabInfo | undefined
  address: string
  setAddress: (value: string) => void
  addressRef: RefObject<HTMLInputElement | null>
  onReloadBuiltin: (tabId: string) => void
}) {
  const { t, i18n: i18nInst } = useTranslation()
  const builtin =
    active?.kind === 'market' ||
    active?.kind === 'settings' ||
    active?.kind === 'workflow' ||
    active?.kind === 'downloads' ||
    active?.kind === 'runs' ||
    active?.kind === 'history' ||
    active?.kind === 'bookmarks'
  const bookmarked = active?.kind === 'page' && state.bookmarks.some((item) => item.url === active.url)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [focused, setFocused] = useState(false)
  const [highlight, setHighlight] = useState(-1)
  const [filters, setFilters] = useState<SuggestionFilters>({ history: true, bookmarks: true, tabs: true })
  const formRef = useRef<HTMLFormElement>(null)
  const suggestOpenRef = useRef(false)
  const historySeqRef = useRef(0)

  const suggestions = useMemo(() => {
    if (!suggestOpen || builtin) return []
    const query = address.trim()
    const now = Date.now()
    const engine = searchEngineOf(state.settings.searchEngine)
    const list: AddressSuggestion[] = []
    if (query) {
      list.push({
        key: 'search',
        kind: 'search',
        title: t('address.searchTitle', { query, engine: t(`searchEngine.${engine.id}`) }),
        url: engine.search + encodeURIComponent(query),
        titleIndices: [],
        urlIndices: [],
        score: 1_000_000
      })
    }
    const add = (
      kind: SuggestionKind,
      title: string,
      url: string,
      recency: number,
      favicon?: string,
      tabId?: string,
      hibernated?: boolean
    ): void => {
      const match = scoreSuggestion(kind, title, url, query, recency)
      if (!match) return
      list.push({
        key: kind + ':' + (tabId ?? url),
        kind,
        title,
        url,
        favicon,
        titleIndices: match.titleIndices,
        urlIndices: match.urlIndices,
        score: match.score,
        tabId,
        hibernated
      })
    }
    if (filters.tabs) {
      state.tabs
        .filter((tab) => tab.kind === 'page')
        .forEach((tab, index) => {
          add('tab', tab.title || t('shell.tabs.untitled'), tab.url, now - index * 1000, tab.favicon, tab.id, tab.hibernated)
        })
    }
    if (filters.bookmarks) {
      const bmList = query ? state.bookmarks : state.bookmarks.slice(0, 24)
      for (const item of bmList) add('bookmark', item.title || item.url, item.url, item.createdAt, item.favicon)
    }
    if (filters.history) {
      const histList = query ? history : history.slice(0, 24)
      for (const item of histList) add('history', item.title || item.url, item.url, item.visitedAt, item.favicon)
    }
    list.sort((a, b) => b.score - a.score)
    const seen = new Set<string>()
    const out: AddressSuggestion[] = []
    for (const item of list) {
      if (item.kind !== 'search') {
        if (seen.has(item.url)) continue
        seen.add(item.url)
      }
      out.push(item)
      if (out.length >= 8) break
    }
    return out
  }, [suggestOpen, builtin, address, filters, history, state.bookmarks, state.settings.searchEngine, state.tabs, i18nInst.language, t])

  const loadHistory = (): void => {
    const seq = ++historySeqRef.current
    void window.browser
      .listHistory()
      .then((items) => {
        if (seq === historySeqRef.current) setHistory(items)
      })
      .catch(() => undefined)
  }

  const choose = (url: string): void => {
    setAddress(url)
    setSuggestOpen(false)
    setHighlight(-1)
    void window.browser.navigate(url)
  }

  const select = (item: AddressSuggestion): void => {
    if (item.kind === 'tab' && item.tabId) {
      void window.browser.activateTab(item.tabId)
      setSuggestOpen(false)
      setHighlight(-1)
      return
    }
    choose(item.url)
  }

  useEffect(() => {
    setSuggestOpen(false)
    setHighlight(-1)
  }, [active?.id])

  useEffect(() => {
    const onDown = (event: globalThis.MouseEvent): void => {
      if (formRef.current && !formRef.current.contains(event.target as Node)) {
        setSuggestOpen(false)
        setHighlight(-1)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [])

  useEffect(() => {
    if (!suggestOpen || builtin) {
      if (suggestOpenRef.current) {
        suggestOpenRef.current = false
        window.browser.hideSuggestions()
      }
      return
    }
    suggestOpenRef.current = true
    const rect = formRef.current?.getBoundingClientRect()
    window.browser.updateSuggestions({
      items: suggestions,
      highlight,
      filters,
      query: address,
      left: Math.round(rect?.left ?? 8),
      width: Math.round(rect?.width ?? window.innerWidth - 16)
    })
  }, [suggestOpen, builtin, suggestions, highlight, filters, address])

  useEffect(() => {
    const offHide = window.browser.onSuggestHide(() => {
      suggestOpenRef.current = false
      setSuggestOpen(false)
      setHighlight(-1)
    })
    const offFilter = window.browser.onSuggestFilter((key) => {
      setFilters((current) => ({ ...current, [key]: !current[key] }))
      setHighlight(-1)
    })
    return () => {
      offHide()
      offFilter()
      window.browser.hideSuggestions()
    }
  }, [])

  const isHttps = !builtin && address.startsWith('https://')
  const isHttp = !builtin && address.startsWith('http://')
  const activeDownloads = state.downloads.filter((d) => d.state === 'progressing').length
  const isWebPage = active?.kind === 'page' && isHttpWebUrl(active.url)
  const matchedWorkflowsCount = useMemo(() => {
    if (!isWebPage || !active) return 0
    let total = 0
    for (const wf of state.workflows) {
      if (wf.tasks && wf.tasks.length > 0) {
        total += wf.tasks.filter((t) => t.matches.length > 0 && urlMatchesAny(active.url, t.matches)).length
      } else if (wf.matches.length > 0 && urlMatchesAny(active.url, wf.matches)) {
        total += 1
      }
    }
    return total
  }, [isWebPage, active, state.workflows])
  const activeWorkflowRun = useMemo(() => {
    if (!state.activeRuns?.length) return undefined
    if (active) {
      const onThis = state.activeRuns.find((r) => r.tabId === active.id)
      if (onThis) return onThis
    }
    return state.activeRuns[0]
  }, [state.activeRuns, active])

  return (
    <div className="relative flex h-11 items-center gap-1.5 border-b border-border/80 bg-bp-surface px-2.5">
      <div className="flex shrink-0 items-center gap-0.5">
        <TipButton
          label={i18n.t('address.nav.back')}
          variant="ghost"
          size="icon"
          className="no-drag size-8 rounded-lg text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground disabled:opacity-35"
          disabled={!state.canBack}
          onClick={() => void window.browser.back()}
        >
          <ArrowLeft className="size-4" />
        </TipButton>
        <TipButton
          label={i18n.t('address.nav.forward')}
          variant="ghost"
          size="icon"
          className="no-drag size-8 rounded-lg text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground disabled:opacity-35"
          disabled={!state.canForward}
          onClick={() => void window.browser.forward()}
        >
          <ArrowRight className="size-4" />
        </TipButton>
        <TipButton
          label={active?.loading ? i18n.t('address.nav.stop') : i18n.t('address.nav.reload')}
          variant="ghost"
          size="icon"
          className="no-drag size-8 rounded-lg text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground"
          onClick={() => {
            if (active?.loading) {
              void window.browser.stop()
              return
            }
            if (active && active.kind !== 'page') onReloadBuiltin(active.id)
            else void window.browser.reload()
          }}
        >
          {active?.loading ? <X className="size-4" /> : <RotateCw className="size-3.5" />}
        </TipButton>
      </div>

      <form
        ref={formRef}
        className={`no-drag mx-0.5 flex h-8 min-w-0 flex-1 items-center gap-2 rounded-xl border px-2.5 transition-all ${
          focused && !builtin
            ? 'border-bp-agent bg-bp-surface ring-3 ring-bp-agent/15'
            : 'border-border/85 bg-bp-canvas/90 hover:border-border'
        }`}
        onSubmit={(event) => {
          event.preventDefault()
          if (highlight >= 0 && suggestions[highlight]) {
            select(suggestions[highlight])
            return
          }
          setSuggestOpen(false)
          void window.browser.navigate(address)
        }}
      >
        <span className="grid size-4 shrink-0 place-items-center">
          {builtin && active ? (
            <BuiltinLeadIcon kind={active.kind} />
          ) : focused || (!isHttps && !isHttp) ? (
            <SearchEngineIcon id={state.settings.searchEngine} />
          ) : isHttps ? (
            <Lock className="size-3.5 text-bp-success" />
          ) : (
            <Globe className="size-3.5 text-muted-foreground" />
          )}
        </span>

        {builtin && active ? (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-secondary-foreground">
              BrowserPilot
            </span>
            <span className="truncate text-[13px] font-medium text-foreground">
              {addressPlaceholder(active, t(`searchEngine.${state.settings.searchEngine}`))}
            </span>
          </div>
        ) : (
          <input
            ref={addressRef}
            value={address}
            onChange={(event) => {
              setAddress(event.target.value)
              setHighlight(-1)
              if (!builtin) setSuggestOpen(true)
            }}
            onFocus={(event) => {
              setFocused(true)
              event.currentTarget.select()
              if (builtin) return
              loadHistory()
              setSuggestOpen(true)
            }}
            onBlur={() => setFocused(false)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setSuggestOpen(true)
                setHighlight((current) => Math.min(current + 1, suggestions.length - 1))
                return
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setHighlight((current) => Math.max(current - 1, -1))
                return
              }
              if (event.key === 'Escape') {
                setSuggestOpen(false)
                setHighlight(-1)
                if (active?.kind === 'page') setAddress(active.url.startsWith('data:') ? '' : active.url)
                return
              }
              if (event.key === 'Enter' && highlight >= 0 && suggestions[highlight]) {
                event.preventDefault()
                select(suggestions[highlight])
              }
            }}
            placeholder={addressPlaceholder(active, t(`searchEngine.${state.settings.searchEngine}`))}
            readOnly={builtin}
            className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        )}

        {active?.kind === 'page' && active.control === 'agent' && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-bp-agent/12 px-2 py-0.5 text-[11px] font-medium text-bp-agent">
            <Bot className="size-3" />
            {t('shell.control.agentShort')}
          </span>
        )}
        {active?.kind === 'page' && active.control === 'handoff' && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
            <Hand className="size-3" />
            {t('shell.control.handoffShort')}
          </span>
        )}

        {!builtin && (
          <button
            type="button"
            title={bookmarked ? t('address.bookmark.remove') : t('address.bookmark.add')}
            className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-bp-surface-hover hover:text-foreground"
            onClick={() => void window.browser.toggleBookmark()}
          >
            <Star fill={bookmarked ? 'currentColor' : 'none'} className={`size-3.5 ${bookmarked ? 'text-amber-500' : ''}`} />
          </button>
        )}
      </form>

      <LoadProgress tab={active} />

      <div className="flex shrink-0 items-center gap-0.5">
        {state.screenRecording && (
          <button
            type="button"
            title={t('menu.stopScreen')}
            onClick={() => void window.browser.toggleScreen()}
            className="no-drag mr-1 inline-flex h-7 items-center gap-1.5 rounded-full border border-bp-recording/30 bg-bp-recording/12 px-2.5 text-[11px] font-medium text-bp-recording transition-colors hover:bg-bp-recording/20"
          >
            <span className="bp-pulse size-2 rounded-full bg-bp-recording" />
            {i18n.t('shell.screen.badge')}
          </button>
        )}

        <Button
          variant="ghost"
          size="sm"
          className={`no-drag h-8 gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
            activeWorkflowRun
              ? 'bg-bp-agent/14 text-bp-agent hover:bg-bp-agent/20'
              : 'text-foreground hover:bg-bp-surface-hover'
          }`}
          title={i18n.t('address.market')}
          onClick={(event) => {
            if (isWebPage) {
              const rect = event.currentTarget.getBoundingClientRect()
              void window.browser.openLayer({ kind: 'workflow', x: Math.round(rect.right), y: Math.round(rect.bottom) })
              return
            }
            void window.browser.openMarket()
          }}
        >
          {activeWorkflowRun ? (
            <span className="bp-pulse size-2 shrink-0 rounded-full bg-bp-agent" />
          ) : (
            <Workflow className="size-3.5 text-bp-agent" />
          )}
          <span className="hidden sm:inline">{i18n.t('address.market')}</span>
          {activeWorkflowRun ? (
            <span className="rounded-full bg-bp-agent/20 px-1.5 py-0 font-mono text-[10px] tabular-nums text-bp-agent">
              {activeWorkflowRun.stepIndex}/{activeWorkflowRun.totalSteps}
            </span>
          ) : isWebPage && matchedWorkflowsCount > 0 ? (
            <span className="rounded-full bg-bp-agent/15 px-1.5 py-0 font-mono text-[10px] font-semibold tabular-nums text-bp-agent">
              {matchedWorkflowsCount}
            </span>
          ) : state.workflows.length > 0 ? (
            <span className="rounded-full bg-secondary px-1.5 py-0 text-[10px] tabular-nums text-muted-foreground">
              {state.workflows.length}
            </span>
          ) : null}
        </Button>

        <TipButton
          variant="ghost"
          size="icon"
          className="no-drag size-8 rounded-lg text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground"
          label={i18n.t('address.kind.runs')}
          onClick={() => void window.browser.openRuns()}
        >
          <Activity className="size-4" />
        </TipButton>

        <Button
          variant="ghost"
          size="icon"
          className="no-drag relative size-8 rounded-lg text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground"
          title={i18n.t('address.downloads')}
          onClick={() => void window.browser.openDownloads()}
        >
          <Download className="size-4" />
          {activeDownloads > 0 && (
            <span className="bp-pulse absolute top-1 right-1 size-2 rounded-full bg-bp-agent" />
          )}
        </Button>

        <TipButton
          variant="ghost"
          size="icon"
          className="no-drag size-8 rounded-lg text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground"
          label={i18n.t('address.bookmark.menu')}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            void window.browser.openLayer({ kind: 'bookmarks', x: Math.round(rect.right), y: Math.round(rect.bottom) })
          }}
        >
          <Bookmark className="size-4" />
        </TipButton>

        <Button
          variant="ghost"
          size="icon"
          className="no-drag size-8 rounded-lg text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground"
          title={i18n.t('address.menu')}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            void window.browser.openLayer({ kind: 'menu', x: Math.round(rect.right), y: Math.round(rect.bottom) })
          }}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </div>
    </div>
  )
}
