import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Clock3, History, RotateCw, Search, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { HistoryEntry } from '../../shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatefulLabel } from '@/components/ui/stateful-label'
import i18n from './i18n'

const timeFormatters = new Map<string, Intl.DateTimeFormat>()

function getTimeFormatter(locale: string): Intl.DateTimeFormat {
  let fmt = timeFormatters.get(locale)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale || undefined, { hour: '2-digit', minute: '2-digit' })
    timeFormatters.set(locale, fmt)
  }
  return fmt
}

function dayKey(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
}

function dayLabel(key: string): string {
  const today = new Date()
  const yesterday = new Date(today.getTime() - 86_400_000)
  if (key === dayKey(today.getTime())) return i18n.t('history.today')
  if (key === dayKey(yesterday.getTime())) return i18n.t('history.yesterday')
  const [year, month, day] = key.split('-').map(Number)
  return i18n.t('history.date', { year, month, day })
}

function timeLabel(timestamp: number): string {
  return getTimeFormatter(i18n.language || 'zh-CN').format(timestamp)
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function Favicon({ entry }: { entry: HistoryEntry }) {
  const [broken, setBroken] = useState(false)
  if (entry.favicon && !broken) {
    return <img src={entry.favicon} alt="" className="size-4 shrink-0 rounded-[4px] object-cover" onError={() => setBroken(true)} />
  }
  return <Clock3 className="size-4 shrink-0 text-muted-foreground" />
}

function Row({ entry, remove }: { entry: HistoryEntry; remove: (id: string) => void }) {
  const open = (): void => {
    void window.browser.openHistory(entry.url)
  }
  const host = domainOf(entry.url)
  return (
    <div
      role="button"
      tabIndex={0}
      className="group flex cursor-default items-center gap-3 px-4 py-2.5 outline-none transition-colors hover:bg-bp-surface-hover focus-visible:bg-bp-surface-hover"
      onClick={open}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          open()
        }
      }}
      title={entry.url}
    >
      <Favicon entry={entry} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[13px] font-medium text-foreground">{entry.title || entry.url}</span>
          {host && (
            <span className="hidden shrink-0 rounded-md bg-secondary px-1.5 py-0 font-mono text-[10.5px] text-muted-foreground sm:inline-block">
              {host}
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate font-mono text-[11px] text-muted-foreground">{entry.url}</span>
      </span>
      <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{timeLabel(entry.visitedAt)}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:text-destructive"
        title={i18n.t('history.deleteOne')}
        onClick={(event) => {
          event.stopPropagation()
          remove(entry.id)
        }}
      >
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  )
}

const PAGE_STEP = 150

export function HistoryPage() {
  useTranslation()
  const [items, setItems] = useState<HistoryEntry[]>([])
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP)
  const [loaded, setLoaded] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const loadSeqRef = useRef(0)

  const load = (): void => {
    const seq = ++loadSeqRef.current
    void window.browser.listHistory().then((list) => {
      if (seq !== loadSeqRef.current) return
      setItems(list)
      setLoaded(true)
    })
  }

  useEffect(() => {
    load()
    let signature = ''
    const off = window.browser.onState((state) => {
      const next = state.tabs
        .filter((tab) => tab.kind === 'page')
        .map((tab) => `${tab.id}:${tab.url}:${tab.title}`)
        .join('|')
      if (next === signature) return
      signature = next
      load()
    })
    return () => {
      loadSeqRef.current += 1
      off()
    }
  }, [])

  useEffect(() => {
    setVisibleLimit(PAGE_STEP)
  }, [deferredQuery])

  useEffect(() => {
    if (!confirmClear) return
    const timer = setTimeout(() => setConfirmClear(false), 5000)
    return () => clearTimeout(timer)
  }, [confirmClear])

  const filtered = useMemo(() => {
    const keyword = deferredQuery.trim().toLowerCase()
    if (!keyword) return items
    return items.filter((entry) => entry.title.toLowerCase().includes(keyword) || entry.url.toLowerCase().includes(keyword))
  }, [items, deferredQuery])

  const visibleItems = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit])

  const groups = useMemo(() => {
    const map = new Map<string, HistoryEntry[]>()
    for (const entry of visibleItems) {
      const key = dayKey(entry.visitedAt)
      const list = map.get(key)
      if (list) list.push(entry)
      else map.set(key, [entry])
    }
    return [...map.entries()]
  }, [visibleItems])

  const remove = (id: string): void => {
    setItems((current) => current.filter((entry) => entry.id !== id))
    void window.browser.deleteHistory(id)
  }

  const clear = (): void => {
    if (!confirmClear) {
      setConfirmClear(true)
      return
    }
    setItems([])
    setConfirmClear(false)
    void window.browser.clearHistory()
  }

  return (
    <div className="bp-scroll-page h-full overflow-y-auto bg-bp-canvas text-foreground">
      <div className="border-b border-border/80 bg-bp-surface/70 px-6 py-4">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl bg-bp-agent/12 text-bp-agent">
              <History className="size-4" />
            </span>
            <h1 className="text-base font-semibold">{i18n.t('history.title')}</h1>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
              {i18n.t('history.count', { count: items.length })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={load}>
              <RotateCw className="size-3.5" />
              {i18n.t('history.refresh')}
            </Button>
            <Button
              type="button"
              variant={confirmClear ? 'destructive' : 'outline'}
              size="sm"
              disabled={items.length === 0}
              onClick={clear}
            >
              <StatefulLabel
                active={confirmClear ? 'confirm' : 'idle'}
                items={[
                  { key: 'idle', content: i18n.t('history.clear') },
                  { key: 'confirm', content: i18n.t('history.confirmClear') }
                ]}
              />
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-3xl gap-4 px-6 py-6">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={i18n.t('history.placeholder')}
            className="search-field h-9 pl-9"
          />
        </div>

        {loaded && filtered.length === 0 && (
          <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-border bg-bp-surface py-16 text-center">
            <Clock3 className="size-6 text-muted-foreground/50" />
            <p className="text-sm font-medium text-muted-foreground">
              {items.length === 0 ? i18n.t('history.empty') : i18n.t('history.noMatch')}
            </p>
            <p className="text-xs text-muted-foreground/80">{i18n.t('history.emptyHint')}</p>
          </div>
        )}

        {groups.map(([key, entries]) => (
          <section key={key} className="overflow-hidden rounded-2xl border border-border bg-bp-surface">
            <h2 className="border-b border-border/70 bg-bp-canvas/60 px-4 py-2 text-xs font-semibold text-muted-foreground">
              {dayLabel(key)}
            </h2>
            <div className="divide-y divide-border/60">
              {entries.map((entry) => (
                <Row key={entry.id} entry={entry} remove={remove} />
              ))}
            </div>
          </section>
        ))}

        {filtered.length > visibleLimit && (
          <div className="flex justify-center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="tabular-nums"
              onClick={() => setVisibleLimit((cur) => cur + PAGE_STEP)}
            >
              {`${visibleLimit} / ${filtered.length}`}
            </Button>
          </div>
        )}

        {items.length > 0 && <p className="pb-4 text-center text-xs text-muted-foreground">{i18n.t('history.footer')}</p>}
      </div>
    </div>
  )
}
