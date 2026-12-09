import { useEffect, useRef, type ReactNode } from 'react'
import { Clock3, CornerDownLeft, Moon, PanelTop, Search, Star } from 'lucide-react'
import type { AddressSuggestion, SuggestPayload } from '../../../shared/types'
import i18n from '../i18n'

function suggestionHighlight(text: string, indices: number[], className: string): ReactNode {
  if (!indices.length) return text
  const nodes: ReactNode[] = []
  let last = 0
  for (const index of indices) {
    if (index < last || index >= text.length) continue
    if (index > last) nodes.push(text.slice(last, index))
    nodes.push(
      <mark key={index} className={'rounded-[3px] px-0 font-semibold text-inherit ' + className}>
        {text[index]}
      </mark>
    )
    last = index + 1
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

function suggestionKindLabel(kind: AddressSuggestion['kind']): string {
  if (kind === 'search') return i18n.t('suggestions.kind.search')
  if (kind === 'bookmark') return i18n.t('suggestions.kind.bookmark')
  if (kind === 'history') return i18n.t('suggestions.kind.history')
  return i18n.t('suggestions.kind.tab')
}

export function SuggestionsPanel({ data }: { data: SuggestPayload }) {
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[data-highlighted="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [data.highlight])

  return (
    <div
      data-origin="top-start"
      className="bp-popup-shadow bp-pop-in absolute top-1.5 overflow-hidden rounded-2xl border border-border bg-bp-elevated text-foreground"
      style={{ left: Math.round(data.left), width: Math.round(data.width) }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div ref={listRef} className="bp-scroll-contain max-h-[65vh] overflow-y-auto p-1.5">
        {data.items.length === 0 && (
          <p className="px-4 py-8 text-center text-xs text-muted-foreground">{i18n.t('suggestions.noMatch')}</p>
        )}
        {data.items.map((item, index) => {
          const active = index === data.highlight
          return (
            <button
              key={item.key}
              type="button"
              data-highlighted={active ? 'true' : undefined}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors ${
                active ? 'bg-accent text-accent-foreground' : 'hover:bg-bp-surface-hover'
              }`}
              onClick={() => window.browser.pickSuggestion(item.key)}
            >
              <span className="grid size-5 shrink-0 place-items-center rounded-md bg-secondary/70">
                {item.kind === 'search' ? (
                  <Search className="size-3.5 text-bp-agent" />
                ) : item.kind === 'bookmark' ? (
                  <Star className="size-3.5 text-amber-500" />
                ) : item.kind === 'history' ? (
                  <Clock3 className="size-3.5 text-muted-foreground" />
                ) : item.hibernated ? (
                  <Moon className="size-3.5 text-muted-foreground" />
                ) : item.favicon ? (
                  <img src={item.favicon} alt="" className="size-3.5 rounded-[3px] object-cover" />
                ) : (
                  <PanelTop className="size-3.5 text-muted-foreground" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-foreground">
                  {suggestionHighlight(item.title, item.titleIndices, 'bg-amber-500/25')}
                </span>
                {item.kind !== 'search' && (
                  <span className="block truncate font-mono text-[11px] text-muted-foreground">
                    {suggestionHighlight(item.url, item.urlIndices, 'bg-bp-agent/20 text-bp-agent')}
                  </span>
                )}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                {suggestionKindLabel(item.kind)}
                {active && <CornerDownLeft className="size-2.5 text-bp-agent" />}
              </span>
            </button>
          )
        })}
      </div>
      <div className="flex items-center gap-1.5 border-t border-border/80 bg-bp-canvas/60 px-3 py-1.5 text-[11px] text-muted-foreground">
        <span className="pr-1">{i18n.t('suggestions.filter')}</span>
        <FilterPill
          active={data.filters.history}
          icon={<Clock3 className="size-3" />}
          label={i18n.t('history.title')}
          onClick={() => window.browser.toggleSuggestFilter('history')}
        />
        <FilterPill
          active={data.filters.bookmarks}
          icon={<Star className="size-3" />}
          label={i18n.t('address.bookmark.menu')}
          onClick={() => window.browser.toggleSuggestFilter('bookmarks')}
        />
        <FilterPill
          active={data.filters.tabs}
          icon={<PanelTop className="size-3" />}
          label={i18n.t('suggestions.tabs')}
          onClick={() => window.browser.toggleSuggestFilter('tabs')}
        />
      </div>
    </div>
  )
}

function FilterPill({ active, icon, label, onClick }: { active: boolean; icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors ${
        active
          ? 'bg-bp-agent/15 text-bp-agent'
          : 'text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground'
      }`}
    >
      {icon}
      {label}
    </button>
  )
}
