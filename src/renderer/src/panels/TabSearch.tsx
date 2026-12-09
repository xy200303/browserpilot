import { useEffect, useMemo, useRef, useState } from 'react'
import { Bot, CornerDownLeft, Hand, Moon, Search } from 'lucide-react'
import type { UiState } from '../../../shared/types'
import { Input } from '@/components/ui/input'
import i18n from '../i18n'

export function TabSearch({ state, close }: { state: UiState; close: () => void }) {
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    ref.current?.focus()
  }, [])

  useEffect(() => {
    setHighlight(0)
  }, [query])

  const keyword = query.trim().toLowerCase()
  const tabs = useMemo(
    () => state.tabs.filter((tab) => !keyword || tab.title.toLowerCase().includes(keyword) || tab.url.toLowerCase().includes(keyword)),
    [state.tabs, keyword]
  )

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[data-highlighted="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [highlight])

  const open = (tabId: string): void => {
    void window.browser.activateTab(tabId)
    close()
  }

  return (
    <div
      className="absolute inset-0 grid place-items-start justify-center bg-black/25 pt-[11vh] dark:bg-black/50"
      onMouseDown={(event) => event.stopPropagation()}
    >
      <button type="button" aria-label={i18n.t('shell.common.close')} className="absolute inset-0 cursor-default" onClick={close} />
      <div
        data-origin="center"
        className="bp-popup-shadow bp-pop-in relative z-10 w-[min(42rem,calc(100%-2rem))] overflow-hidden rounded-2xl border border-border bg-bp-elevated text-foreground"
      >
        <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-2.5">
          <Search className="size-4 shrink-0 text-bp-agent" />
          <Input
            ref={ref}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={i18n.t('panels.tabSearchPlaceholder')}
            className="h-8 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setHighlight((current) => Math.min(current + 1, tabs.length - 1))
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setHighlight((current) => Math.max(current - 1, 0))
              }
              if (event.key === 'Enter' && tabs[highlight]) open(tabs[highlight].id)
            }}
          />
          <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
            {tabs.length}
          </span>
        </div>

        <div ref={listRef} className="bp-scroll-contain max-h-[52vh] overflow-y-auto p-1.5">
          {tabs.length === 0 && <p className="p-6 text-center text-xs text-muted-foreground">{i18n.t('panels.tabSearchEmpty')}</p>}
          {tabs.map((tab, index) => {
            const selected = index === highlight
            return (
              <button
                key={tab.id}
                type="button"
                data-highlighted={selected ? 'true' : undefined}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors ${
                  selected ? 'bg-accent text-accent-foreground' : 'hover:bg-bp-surface-hover'
                }`}
                onMouseEnter={() => setHighlight(index)}
                onClick={() => open(tab.id)}
              >
                <span className="grid size-5 shrink-0 place-items-center">
                  {tab.hibernated ? (
                    <Moon className="size-3.5 text-muted-foreground" />
                  ) : tab.favicon ? (
                    <img src={tab.favicon} alt="" className="size-4 rounded-[4px] object-cover" />
                  ) : (
                    <span className="grid size-4 place-items-center rounded-[4px] bg-secondary text-[9px] font-medium text-secondary-foreground">
                      {(tab.title || i18n.t('shell.tabs.untitledShort')).slice(0, 1)}
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-foreground">
                    {tab.title || i18n.t('shell.tabs.untitled')}
                  </span>
                  <span className="block truncate font-mono text-[11px] text-muted-foreground">{tab.url}</span>
                </span>
                {tab.control === 'agent' && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-bp-agent/15 px-2 py-0.5 text-[10px] font-medium text-bp-agent">
                    <Bot className="size-2.5" />
                    {i18n.t('shell.control.agentShort')}
                  </span>
                )}
                {tab.control === 'handoff' && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                    <Hand className="size-2.5" />
                    {i18n.t('shell.control.handoffShort')}
                  </span>
                )}
                {tab.active && (
                  <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    {i18n.t('panels.current')}
                  </span>
                )}
                {selected && <CornerDownLeft className="size-3.5 shrink-0 text-bp-agent" />}
              </button>
            )
          })}
        </div>
        <div className="border-t border-border/80 bg-bp-canvas/60 px-3.5 py-1.5 text-[11px] text-muted-foreground">
          {i18n.t('panels.tabSearchHint')}
        </div>
      </div>
    </div>
  )
}
