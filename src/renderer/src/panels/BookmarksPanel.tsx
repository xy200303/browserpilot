import { useState } from 'react'
import { ChevronDown, Settings2, Star, X } from 'lucide-react'
import type { UiState } from '../../../shared/types'
import { Button } from '@/components/ui/button'
import { popoverPosition } from './position'
import i18n from '../i18n'

export function BookmarksPanel({ x, y, state, close }: { x: number; y: number; state: UiState; close: () => void }) {
  const width = 336
  const [folded, setFolded] = useState(false)
  const { left, top } = popoverPosition(x, y, width, 8, 380, 'end')
  return (
    <div
      data-origin="top-end"
      className="bp-popup-shadow bp-pop-in absolute z-20 overflow-hidden rounded-2xl border border-border bg-bp-elevated text-foreground"
      style={{ left, top, width }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div className="flex items-center gap-2 border-b border-border/80 px-3.5 py-2.5">
        <Star className="size-4 text-amber-500" />
        <span className="text-sm font-semibold">{i18n.t('address.bookmark.menu')}</span>
        <span className="rounded-full bg-secondary px-1.5 py-0 text-[10px] tabular-nums text-muted-foreground">
          {state.bookmarks.length}
        </span>
        <span className="flex-1" />
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          title={i18n.t('panels.manageBookmarks')}
          onClick={() => {
            void window.browser.openBookmarksPage()
            close()
          }}
        >
          <Settings2 className="size-3.5" />
        </Button>
        <Button type="button" variant="ghost" size="icon-xs" title={i18n.t('shell.common.close')} onClick={close}>
          <X className="size-3.5" />
        </Button>
      </div>
      <button
        type="button"
        className="flex w-full items-center gap-2 border-b border-border/70 bg-bp-canvas/50 px-3.5 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-bp-surface-hover hover:text-foreground"
        onClick={() => setFolded(!folded)}
      >
        <ChevronDown className={`size-3.5 transition-transform ${folded ? '-rotate-90' : ''}`} />
        <span>{i18n.t('panels.bar')}</span>
      </button>
      {!folded && (
        <div className="bp-scroll-contain max-h-[52vh] overflow-y-auto p-1.5">
          {state.bookmarks.length === 0 && (
            <div className="px-4 py-8 text-center">
              <Star className="mx-auto size-5 text-muted-foreground/50" />
              <p className="mt-2 text-xs font-medium text-muted-foreground">{i18n.t('panels.emptyBookmarks')}</p>
              <p className="mt-1 text-[11px] text-muted-foreground/80">{i18n.t('bookmarks.emptyHint')}</p>
            </div>
          )}
          {state.bookmarks.map((item) => (
            <button
              key={item.id}
              type="button"
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-bp-surface-hover"
              title={item.url}
              onClick={() => {
                void window.browser.openBookmark(item.url)
                close()
              }}
            >
              <span className="grid size-4 shrink-0 place-items-center">
                {item.favicon ? (
                  <img src={item.favicon} alt="" className="size-4 rounded-[3px] object-cover" />
                ) : (
                  <Star className="size-3.5 text-amber-500/80" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-foreground">{item.title || item.url}</span>
                <span className="block truncate font-mono text-[10.5px] text-muted-foreground">{item.url}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
