import { Children, isValidElement, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import i18n from './i18n'
import type { LayerPayload, SuggestPayload, TabInfo, UiState } from '../../shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AboutCard } from './panels/AboutCard'
import { SuggestionsPanel } from './panels/SuggestionsPanel'
import { EnvPanel } from './panels/EnvPanel'
import { BookmarksPanel } from './panels/BookmarksPanel'
import { TabSearch } from './panels/TabSearch'
import { WorkflowQuickPanel } from './panels/WorkflowQuickPanel'

export function PopupApp() {
  const [state, setState] = useState<UiState | null>(null)
  const [layer, setLayer] = useState<LayerPayload | null>(null)
  const [groupName, setGroupName] = useState('')
  const [groupFor, setGroupFor] = useState<TabInfo | null>(null)
  const [suggestData, setSuggestData] = useState<SuggestPayload | null>(null)
  const layerRef = useRef<LayerPayload | null>(null)

  useEffect(() => {
    document.documentElement.classList.add('popup')
    void window.browser.getState().then(setState)
    void window.browser.currentLayer().then(setLayer)
    const offState = window.browser.onState(setState)
    const offLayer = window.browser.onLayer((nextLayer) => {
      setLayer(nextLayer)
      if (nextLayer) {
        void window.browser.getState().then(setState)
      }
    })
    const offSuggest = window.browser.onSuggestData(setSuggestData)
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      if (layerRef.current?.kind === 'suggest') window.browser.hideSuggestions()
      else void window.browser.closeLayer()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      offState()
      offLayer()
      offSuggest()
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  useEffect(() => {
    layerRef.current = layer
  }, [layer])

  const layerKey = layerIdentity(layer)
  useEffect(() => {
    setGroupFor(null)
    setGroupName('')
  }, [layerKey])

  if (!layer) return <div className="h-full" />

  const close = (): void => {
    if (layer?.kind === 'suggest') window.browser.hideSuggestions()
    else void window.browser.closeLayer()
  }

  const dim = layer.kind === 'about' || Boolean(groupFor)

  return (
    <div className={`relative flex h-full w-full items-center justify-center ${dim ? 'bg-black/25 dark:bg-black/50' : ''}`}>
      <button type="button" aria-label={i18n.t('shell.common.close')} className="absolute inset-0 cursor-default" onClick={close} />
      {layer.kind === 'menu' && state && <WindowMenu key={`menu:${layer.x}:${layer.y}`} x={layer.x} y={layer.y} state={state} close={close} />}
      {layer.kind === 'context' &&
        state &&
        !groupFor &&
        (() => {
          const liveTab = state.tabs.find((t) => t.id === layer.tab.id) ?? layer.tab
          return (
            <TabMenu
              key={`ctx:${liveTab.id}:${layer.x}:${layer.y}`}
              x={layer.x}
              y={layer.y}
              state={state}
              tab={liveTab}
              close={close}
              onGroup={() => setGroupFor(liveTab)}
            />
          )
        })()}
      {layer.kind === 'context' && state && groupFor && (
        <GroupForm state={state} tab={groupFor} name={groupName} setName={setGroupName} close={close} />
      )}
      {layer.kind === 'about' && state && <AboutCard version={state.version} close={close} />}
      {layer.kind === 'tabs' && state && <TabSearch state={state} close={close} />}
      {layer.kind === 'bookmarks' && state && (
        <BookmarksPanel key={`bm:${layer.x}:${layer.y}`} x={layer.x} y={layer.y} state={state} close={close} />
      )}
      {layer.kind === 'suggest' && suggestData && <SuggestionsPanel data={suggestData} />}
      {layer.kind === 'env' && state && (
        <EnvPanel key={`env:${layer.envId}:${layer.x}:${layer.y}`} x={layer.x} y={layer.y} envId={layer.envId} state={state} close={close} />
      )}
      {layer.kind === 'workflow' && state && (
        <WorkflowQuickPanel
          key={`wf:${layer.id ?? ''}:${layer.x}:${layer.y}`}
          x={layer.x}
          y={layer.y}
          initialId={layer.id}
          state={state}
          close={close}
        />
      )}
    </div>
  )
}

function layerIdentity(layer: LayerPayload | null): string {
  if (!layer) return ''
  if (layer.kind === 'context') return `${layer.kind}:${layer.tab.id}:${layer.x}:${layer.y}`
  return layer.kind
}

async function saveGroup(state: UiState, tab: TabInfo, name: string, close: () => void): Promise<void> {
  const title = name.trim()
  if (!title) return
  const existing = state.groups.find((group) => group.name === title)
  if (existing) {
    await window.browser.assignGroup({ tabId: tab.id, groupId: existing.id })
    close()
    return
  }
  const result = await window.browser.createGroup({ name: title })
  const groupId = (result as { groupId?: string })?.groupId
  if (groupId) await window.browser.assignGroup({ tabId: tab.id, groupId })
  close()
}

function GroupForm({
  state,
  tab,
  name,
  setName,
  close
}: {
  state: UiState
  tab: TabInfo
  name: string
  setName: (value: string) => void
  close: () => void
}) {
  return (
    <form
      data-origin="center"
      className="bp-popup-shadow bp-pop-in relative z-10 grid w-80 gap-4 rounded-2xl border border-border bg-bp-elevated p-4 text-sm text-popover-foreground"
      onMouseDown={(event) => event.stopPropagation()}
      onSubmit={(event) => {
        event.preventDefault()
        void saveGroup(state, tab, name, close)
      }}
    >
      <div>
        <div className="text-sm font-semibold">{i18n.t('menu.group.title')}</div>
        <p className="mt-1 text-xs text-muted-foreground">{i18n.t('menu.group.detail')}</p>
      </div>
      {state.groups.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {state.groups.map((group) => (
            <Button
              key={group.id}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                void window.browser.assignGroup({ tabId: tab.id, groupId: group.id }).finally(close)
              }}
            >
              <span className="size-2 rounded-full" style={{ background: group.color }} />
              {group.name}
            </Button>
          ))}
        </div>
      )}
      <Input
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing && event.key === 'Enter') {
            event.preventDefault()
          }
        }}
        placeholder={i18n.t('menu.group.placeholder')}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={close}>
          {i18n.t('shell.common.cancel')}
        </Button>
        <Button type="submit" size="sm">
          {i18n.t('shell.common.ok')}
        </Button>
      </div>
    </form>
  )
}

function after(task: Promise<unknown>, close: () => void): void {
  void task.catch(() => undefined).finally(() => close())
}

function WindowMenu({ x, y, state, close }: { x: number; y: number; state: UiState; close: () => void }) {
  return (
    <AnchoredMenu x={x} y={y} align="end" width={232}>
      <MenuItem onSelect={() => after(window.browser.createEnv({ name: i18n.t('menu.newEnv') }), close)}>
        {i18n.t('menu.newEnv')}
      </MenuItem>
      <MenuItem onSelect={() => after(window.browser.copyEnv(), close)}>{i18n.t('menu.copyAgentPrompt')}</MenuItem>
      <MenuSeparator />
      <MenuItem onSelect={() => after(window.browser.openRuns(), close)}>{i18n.t('address.kind.runs')}</MenuItem>
      <MenuItem onSelect={() => after(window.browser.openHistoryPage(), close)}>{i18n.t('menu.history')}</MenuItem>
      <MenuItem onSelect={() => void window.browser.openLayer({ kind: 'bookmarks', x, y })}>{i18n.t('menu.bookmarks')}</MenuItem>
      <MenuItem onSelect={() => void window.browser.openTabSearch()}>
        <span>{i18n.t('menu.searchTabs')}</span>
        <MenuShortcut>Ctrl+Shift+A</MenuShortcut>
      </MenuItem>
      <MenuItem onSelect={() => after(window.browser.restoreTab(), close)}>{i18n.t('menu.reopenTab')}</MenuItem>
      <MenuSeparator />
      <MenuItem onSelect={() => after(window.browser.toggleScreen(), close)}>
        {state.screenRecording ? i18n.t('menu.stopScreen') : i18n.t('menu.startScreen')}
      </MenuItem>
      <MenuItem onSelect={() => after(window.browser.devtools(), close)}>{i18n.t('menu.devtools')}</MenuItem>
      <MenuSeparator />
      <MenuItem onSelect={() => after(window.browser.openSettings(), close)}>{i18n.t('menu.settings')}</MenuItem>
    </AnchoredMenu>
  )
}

function TabMenu({
  x,
  y,
  state,
  tab,
  close,
  onGroup
}: {
  x: number
  y: number
  state: UiState
  tab: TabInfo
  close: () => void
  onGroup: () => void
}) {
  const vertical = state.layout === 'left'
  return (
    <AnchoredMenu x={x} y={y} align="start" width={264}>
      <MenuItem
        onSelect={() => {
          void window.browser.copyTab(tab.id)
          close()
        }}
      >
        {i18n.t('menu.copyTabPrompt')}
      </MenuItem>
      <MenuItem
        onSelect={() => {
          void window.browser.devtoolsTab(tab.id)
          close()
        }}
      >
        {i18n.t('menu.devtools')}
      </MenuItem>
      <MenuSeparator />
      <MenuItem
        onSelect={() => {
          void window.browser.openTabBelow(tab.id)
          close()
        }}
      >
        {i18n.t('menu.newTabBelow')}
      </MenuItem>
      <MenuItem onSelect={onGroup}>{i18n.t('menu.addToGroup')}</MenuItem>
      {tab.groupId && (
        <MenuItem
          onSelect={() => {
            void window.browser.assignGroup({ tabId: tab.id, groupId: null })
            close()
          }}
        >
          {i18n.t('menu.removeFromGroup')}
        </MenuItem>
      )}
      <MenuSeparator />
      <MenuItem
        onSelect={() => {
          void window.browser.reloadTab(tab.id)
          close()
        }}
      >
        <span>{i18n.t('menu.reload')}</span>
        <MenuShortcut>Ctrl+R</MenuShortcut>
      </MenuItem>
      <MenuItem
        onSelect={() => {
          void window.browser.duplicateTab(tab.id)
          close()
        }}
      >
        <span>{i18n.t('menu.duplicateTab')}</span>
        <MenuShortcut>Ctrl+Shift+K</MenuShortcut>
      </MenuItem>
      <MenuItem
        onSelect={() => {
          void window.browser.pinTab(tab.id)
          close()
        }}
      >
        {tab.pinned ? i18n.t('menu.unpin') : i18n.t('menu.pin')}
      </MenuItem>
      <MenuItem
        onSelect={() => {
          void window.browser.muteTab(tab.id)
          close()
        }}
      >
        <span>{tab.muted ? i18n.t('menu.unmuteTab') : i18n.t('menu.muteTab')}</span>
        <MenuShortcut>Ctrl+M</MenuShortcut>
      </MenuItem>
      <MenuItem
        disabled={tab.hibernated || tab.kind !== 'page' || tab.active}
        onSelect={() => {
          void window.browser.hibernateTab(tab.id)
          close()
        }}
      >
        {i18n.t('menu.hibernateTab')}
      </MenuItem>
      <MenuItem
        onSelect={() => {
          void window.browser.hibernateOtherTabs()
          close()
        }}
      >
        {i18n.t('menu.hibernateOthers')}
      </MenuItem>
      <MenuSeparator />
      <MenuItem
        onSelect={() => {
          void window.browser.closeTab(tab.id)
          close()
        }}
      >
        <span>{i18n.t('menu.closeTab')}</span>
        <MenuShortcut>Ctrl+W</MenuShortcut>
      </MenuItem>
      <MenuItem
        onSelect={() => {
          void window.browser.closeOtherTabs(tab.id)
          close()
        }}
      >
        {i18n.t('menu.closeOthers')}
      </MenuItem>
      <MenuItem
        onSelect={() => {
          void window.browser.closeTabsBelow(tab.id)
          close()
        }}
      >
        {i18n.t('menu.closeBelow')}
      </MenuItem>
      <MenuSeparator />
      <MenuItem
        onSelect={() => {
          void window.browser.restoreTab()
          close()
        }}
      >
        <span>{i18n.t('menu.reopenTab')}</span>
        <MenuShortcut>Ctrl+Shift+T</MenuShortcut>
      </MenuItem>
      <MenuItem
        onSelect={() => {
          void window.browser.updateSettings({ tabLayout: vertical ? 'top' : 'left' })
          close()
        }}
      >
        <span>{vertical ? i18n.t('menu.verticalOff') : i18n.t('menu.verticalOn')}</span>
        <MenuShortcut>Ctrl+Shift+,</MenuShortcut>
      </MenuItem>
    </AnchoredMenu>
  )
}

type MenuItemProps = {
  disabled?: boolean
  onSelect: () => void
  children: ReactNode
}

function MenuItem(_props: MenuItemProps): ReactElement | null {
  return null
}

function MenuSeparator(): ReactElement | null {
  return null
}

function MenuShortcut({ children }: { children: ReactNode }) {
  return <span className="ml-auto pl-4 font-mono text-[11px] text-muted-foreground">{children}</span>
}

function AnchoredMenu({
  x,
  y,
  align,
  width,
  children
}: {
  x: number
  y: number
  align: 'start' | 'end'
  width: number
  children: ReactNode
}) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [activeIdx, setActiveIdx] = useState(-1)
  const [pos, setPos] = useState<{ left: number; top: number }>(() => {
    const rawLeft = align === 'end' ? x - width : x
    return {
      left: Math.round(Math.min(Math.max(8, rawLeft), Math.max(8, window.innerWidth - width - 8))),
      top: Math.round(Math.max(8, y + 4))
    }
  })

  useLayoutEffect(() => {
    const el = menuRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const rawLeft = align === 'end' ? x - width : x
    const left = Math.round(Math.min(Math.max(8, rawLeft), Math.max(8, window.innerWidth - width - 8)))
    const maxTop = Math.max(8, window.innerHeight - Math.ceil(rect.height) - 8)
    const top = Math.round(Math.min(Math.max(8, y + 4), maxTop))
    setPos((prev) => (prev.left === left && prev.top === top ? prev : { left, top }))
  }, [x, y, align, width])

  const entries = Children.toArray(children).filter(isValidElement)
  const selectableIndices: number[] = []
  entries.forEach((child, index) => {
    if (child.type === MenuItem && !(child.props as MenuItemProps).disabled) {
      selectableIndices.push(index)
    }
  })

  useEffect(() => {
    menuRef.current?.focus()
  }, [])

  return (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      data-origin={align === 'end' ? 'top-end' : 'top-start'}
      className="bp-popup-shadow bp-pop-in bp-scroll-contain absolute z-20 max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl border border-border bg-bp-elevated p-1.5 text-[13px] text-popover-foreground outline-none select-none"
      style={{ left: pos.left, top: pos.top, width }}
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (!selectableIndices.length) return
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          const cur = selectableIndices.indexOf(activeIdx)
          const next = selectableIndices[(cur + 1) % selectableIndices.length]
          setActiveIdx(next)
        } else if (event.key === 'ArrowUp') {
          event.preventDefault()
          const cur = selectableIndices.indexOf(activeIdx)
          const next = selectableIndices[(cur - 1 + selectableIndices.length) % selectableIndices.length]
          setActiveIdx(next)
        } else if (event.key === 'Home') {
          event.preventDefault()
          setActiveIdx(selectableIndices[0])
        } else if (event.key === 'End') {
          event.preventDefault()
          setActiveIdx(selectableIndices[selectableIndices.length - 1])
        } else if (event.key === 'Enter' && activeIdx >= 0) {
          event.preventDefault()
          const target = entries[activeIdx]
          if (target && target.type === MenuItem) {
            const props = target.props as MenuItemProps
            if (!props.disabled) props.onSelect()
          }
        }
      }}
    >
      {entries.map((child, index) => {
        if (child.type === MenuSeparator) {
          return <div key={`sep-${index}`} role="separator" className="-mx-1.5 my-1 h-px bg-border/80" />
        }
        if (child.type === MenuItem) {
          const { disabled, onSelect, children: label } = child.props as MenuItemProps
          const active = activeIdx === index && !disabled
          return (
            <button
              key={`item-${index}`}
              type="button"
              role="menuitem"
              disabled={disabled}
              onMouseEnter={() => !disabled && setActiveIdx(index)}
              onMouseLeave={() => setActiveIdx(-1)}
              onClick={() => {
                if (!disabled) onSelect()
              }}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] leading-5 transition-colors outline-none ${
                disabled
                  ? 'cursor-default opacity-40'
                  : active
                    ? 'bg-accent text-accent-foreground'
                    : 'text-popover-foreground hover:bg-accent hover:text-accent-foreground'
              }`}
            >
              {label}
            </button>
          )
        }
        return child
      })}
    </div>
  )
}
