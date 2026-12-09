import { useMemo, useState } from 'react'
import { Bookmark, Search, Star, Trash2 } from 'lucide-react'
import type { UiState } from '../../shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatefulLabel } from '@/components/ui/stateful-label'
import i18n from './i18n'

function Favicon({ favicon }: { favicon?: string }) {
  const [broken, setBroken] = useState(false)
  if (favicon && !broken) {
    return <img src={favicon} alt="" className="size-4 shrink-0 rounded-[4px] object-cover" onError={() => setBroken(true)} />
  }
  return <Star className="size-4 shrink-0 text-amber-500" />
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export function BookmarksPage({ state }: { state: UiState }) {
  const [query, setQuery] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const items = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return state.bookmarks
    return state.bookmarks.filter((item) => item.title.toLowerCase().includes(keyword) || item.url.toLowerCase().includes(keyword))
  }, [query, state.bookmarks])

  const clear = (): void => {
    if (!confirmClear) {
      setConfirmClear(true)
      return
    }
    setConfirmClear(false)
    void window.browser.clearBookmarks()
  }

  return (
    <div className="bp-scroll-page h-full overflow-y-auto bg-bp-canvas text-foreground">
      <div className="border-b border-border/80 bg-bp-surface/70 px-6 py-4">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl bg-amber-500/15 text-amber-500">
              <Bookmark className="size-4" />
            </span>
            <h1 className="text-base font-semibold">{i18n.t('bookmarks.title')}</h1>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
              {i18n.t('bookmarks.count', { count: state.bookmarks.length })}
            </span>
          </div>
          <Button
            type="button"
            variant={confirmClear ? 'destructive' : 'outline'}
            size="sm"
            disabled={state.bookmarks.length === 0}
            onClick={clear}
          >
            <StatefulLabel
              active={confirmClear ? 'confirm' : 'idle'}
              items={[
                { key: 'idle', content: i18n.t('bookmarks.clear') },
                { key: 'confirm', content: i18n.t('bookmarks.confirmClear') }
              ]}
            />
          </Button>
        </div>
      </div>

      <div className="mx-auto grid max-w-3xl gap-4 px-6 py-6">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={i18n.t('bookmarks.placeholder')}
            className="search-field h-9 pl-9"
          />
        </div>

        {state.bookmarks.length === 0 && (
          <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-border bg-bp-surface py-16 text-center">
            <Star className="size-6 text-muted-foreground/50" />
            <p className="text-sm font-medium text-muted-foreground">{i18n.t('bookmarks.empty')}</p>
            <p className="text-xs text-muted-foreground/80">{i18n.t('bookmarks.emptyHint')}</p>
          </div>
        )}

        {state.bookmarks.length > 0 && items.length === 0 && (
          <p className="py-10 text-center text-sm text-muted-foreground">{i18n.t('bookmarks.noMatch')}</p>
        )}

        {items.length > 0 && (
          <div className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border bg-bp-surface">
            {items.map((item) => {
              const host = domainOf(item.url)
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  className="group flex cursor-default items-center gap-3 px-4 py-2.5 outline-none transition-colors hover:bg-bp-surface-hover focus-visible:bg-bp-surface-hover"
                  title={item.url}
                  onClick={() => void window.browser.openBookmark(item.url)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      void window.browser.openBookmark(item.url)
                    }
                  }}
                >
                  <Favicon favicon={item.favicon} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium text-foreground">{item.title || item.url}</span>
                      {host && (
                        <span className="hidden shrink-0 rounded-md bg-secondary px-1.5 py-0 font-mono text-[10.5px] text-muted-foreground sm:inline-block">
                          {host}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-muted-foreground">{item.url}</span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:text-destructive"
                    title={i18n.t('bookmarks.delete')}
                    onClick={(event) => {
                      event.stopPropagation()
                      void window.browser.deleteBookmark(item.id)
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              )
            })}
          </div>
        )}

        {state.bookmarks.length > 0 && <p className="pb-4 text-center text-xs text-muted-foreground">{i18n.t('bookmarks.footer')}</p>}
      </div>
    </div>
  )
}
