import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Activity, Bookmark, ChevronDown, Clock3, Download, Moon, Pin, Plus, Search, Settings, Workflow, X } from 'lucide-react'
import type { TabInfo, UiState } from '../../shared/types'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import i18n from './i18n'

export function RailApp() {
  const [state, setState] = useState<UiState | null>(null)
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const [layerOpen, setLayerOpen] = useState(false)
  const pinned = useRef(false)
  const hovering = useRef(false)
  const menuRef = useRef(false)
  const timer = useRef<number | null>(null)
  const shrinkTimer = useRef<number | null>(null)
  const optionsWrapRef = useRef<HTMLDivElement>(null)
  const expanded = open || Boolean(state?.railPinned)

  useEffect(() => {
    pinned.current = Boolean(state?.railPinned)
    if (state?.railPinned) {
      if (shrinkTimer.current) window.clearTimeout(shrinkTimer.current)
      setOpen(false)
    }
  }, [state?.railPinned])

  useEffect(() => {
    menuRef.current = menu
  }, [menu])

  const scheduleCollapse = (delay = 140): void => {
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      if (pinned.current || hovering.current || menuRef.current) return
      setOpen(false)
      setMenu(false)
      if (shrinkTimer.current) window.clearTimeout(shrinkTimer.current)
      shrinkTimer.current = window.setTimeout(() => {
        if (!pinned.current && !hovering.current) {
          void window.browser.setRailOpen(false)
        }
      }, 170)
    }, delay)
  }

  useEffect(() => {
    void window.browser.getState().then(setState)
    const offState = window.browser.onState(setState)
    const offLayer = window.browser.onLayer((payload) => {
      const hasLayer = Boolean(payload)
      setLayerOpen(hasLayer)
      if (!hasLayer && !hovering.current && !pinned.current && !menuRef.current) {
        scheduleCollapse(40)
      }
    })
    return () => {
      offState()
      offLayer()
    }
  }, [])

  useEffect(() => {
    if (!menu) return
    const onDown = (event: globalThis.MouseEvent): void => {
      if (optionsWrapRef.current && !optionsWrapRef.current.contains(event.target as Node)) {
        setMenu(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [menu])

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current)
      if (shrinkTimer.current) window.clearTimeout(shrinkTimer.current)
    },
    []
  )

  const show = (): void => {
    hovering.current = true
    if (timer.current) window.clearTimeout(timer.current)
    if (shrinkTimer.current) window.clearTimeout(shrinkTimer.current)
    if (pinned.current) return
    void window.browser.setRailOpen(true)
    setOpen(true)
  }

  const hide = (): void => {
    hovering.current = false
    if (menu || layerOpen) {
      if (timer.current) window.clearTimeout(timer.current)
      return
    }
    scheduleCollapse(150)
  }

  if (!state) return <div className="h-full w-12 bg-bp-chrome" />

  const pinnedTabs = state.tabs.filter((tab) => tab.pinned)
  const loose = state.tabs.filter((tab) => !tab.pinned && !tab.groupId)
  const closeOthers = (): void => {
    const keep = state.tabs.find((tab) => tab.active)?.id
    if (keep) void window.browser.closeOtherTabs(keep)
    setMenu(false)
  }

  return (
    <aside
      className={`flex h-full flex-col border-r border-border/80 bg-bp-chrome text-foreground transition-[width,box-shadow] duration-150 ease-out ${
        expanded ? (state.railPinned ? 'w-64' : 'bp-popup-shadow w-64') : 'w-12'
      }`}
      onMouseEnter={show}
      onMouseLeave={hide}
    >
      <div ref={optionsWrapRef} className="relative flex h-9 shrink-0 items-center gap-1 px-1.5">
        <Button
          variant="ghost"
          size="icon"
          title={i18n.t('rail.options')}
          className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
          onClick={() => {
            if (!expanded) show()
            setMenu((cur) => !cur)
          }}
        >
          <ChevronDown className={`size-4 transition-transform duration-150 ${menu && expanded ? 'rotate-180' : ''}`} />
        </Button>

        {menu && expanded && (
          <div
            data-origin="top-start"
            className="bp-popup-shadow bp-pop-in absolute top-9 left-1.5 z-30 w-48 rounded-xl border border-border bg-bp-elevated p-1.5 text-[13px] text-popover-foreground"
          >
            <button
              type="button"
              className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
              onClick={() => {
                setMenu(false)
                void window.browser.newTab()
              }}
            >
              {i18n.t('rail.newTab')}
            </button>
            <button
              type="button"
              className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
              onClick={() => {
                setMenu(false)
                void window.browser.openTabSearch()
              }}
            >
              {i18n.t('menu.searchTabs')}
            </button>
            <button
              type="button"
              className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
              onClick={closeOthers}
            >
              {i18n.t('rail.closeOthers')}
            </button>
          </div>
        )}

        {expanded && (
          <>
            <button
              type="button"
              onClick={() => void window.browser.openTabSearch()}
              className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-border/80 bg-bp-surface/75 px-2 text-xs text-muted-foreground transition-colors hover:bg-bp-surface hover:text-foreground"
            >
              <Search className="size-3 shrink-0" />
              <span className="truncate">{i18n.t('menu.searchTabs')}</span>
            </button>
            <Button
              variant="ghost"
              size="icon-sm"
              title={state.railPinned ? i18n.t('rail.unpin') : i18n.t('rail.pin')}
              className="size-7 shrink-0 rounded-lg text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
              onClick={() => void window.browser.toggleRailPin()}
            >
              <Pin className={`size-3.5 ${state.railPinned ? 'fill-current text-bp-agent' : ''}`} />
            </Button>
          </>
        )}
      </div>

      {pinnedTabs.length > 0 && (
        <div className="shrink-0">
          {pinnedTabs.map((tab) => (
            <RailTab key={tab.id} tab={tab} expanded={expanded} />
          ))}
          <Separator className={`my-1.5 bg-border ${expanded ? 'mx-3' : 'mx-2'}`} />
        </div>
      )}

      <div className="bp-scroll-contain flex min-h-0 flex-1 flex-col gap-0.5 overflow-x-hidden overflow-y-auto py-1">
        {state.groups.map((group) => {
          const tabs = state.tabs.filter((tab) => tab.groupId === group.id && !tab.pinned)
          if (!tabs.length) return null
          return (
            <div key={group.id} className="mb-1">
              <div
                className={`flex h-6 items-center text-[11px] font-medium ${expanded ? 'px-3' : 'justify-center'}`}
                style={{ color: group.color }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.stopPropagation()
                  const tabId = event.dataTransfer.getData('text/plain')
                  if (tabId) void window.browser.assignGroup({ tabId, groupId: group.id })
                }}
              >
                <span className="size-2 shrink-0 rounded-full" style={{ background: group.color }} />
                {expanded && <span className="ml-2 truncate">{group.name}</span>}
              </div>
              {tabs.map((tab) => (
                <RailTab key={tab.id} tab={tab} expanded={expanded} />
              ))}
            </div>
          )
        })}
        {loose.map((tab) => (
          <RailTab key={tab.id} tab={tab} expanded={expanded} />
        ))}
      </div>

      <div className="border-t border-border/70 p-1.5">
        <Button
          variant="ghost"
          className={`h-8 rounded-lg text-xs text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground ${
            expanded ? 'w-full justify-start px-2.5' : 'w-full justify-center px-0'
          }`}
          onClick={() => void window.browser.newTab()}
        >
          <Plus className="size-4 shrink-0" />
          {expanded && <span className="min-w-0 flex-1 truncate text-left">{i18n.t('rail.newTab')}</span>}
          {expanded && <span className="shrink-0 font-mono text-[10px] text-muted-foreground/80">Ctrl+T</span>}
        </Button>
      </div>
    </aside>
  )
}

function RailTab({ tab, expanded }: { tab: TabInfo; expanded: boolean }) {
  const openMenu = (event: MouseEvent<HTMLElement>): void => {
    event.preventDefault()
    const rect = event.currentTarget.getBoundingClientRect()
    void window.browser.openLayer({
      kind: 'context',
      x: Math.round(rect.right + 6),
      y: Math.round(rect.top - 4),
      tab
    })
  }
  const isAgent = tab.control === 'agent'
  const isHandoff = tab.control === 'handoff'

  if (!expanded) {
    return (
      <button
        type="button"
        title={tab.title || i18n.t('shell.tabs.untitled')}
        draggable
        className="relative grid h-9 w-full place-items-center border-0 bg-transparent p-0"
        onDragStart={(event) => {
          event.dataTransfer.setData('text/plain', tab.id)
          event.dataTransfer.effectAllowed = 'move'
        }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.stopPropagation()
          const tabId = event.dataTransfer.getData('text/plain')
          if (tabId && tabId !== tab.id) void window.browser.assignGroup({ tabId, groupId: tab.groupId })
        }}
        onClick={() => void window.browser.activateTab(tab.id)}
        onContextMenu={openMenu}
      >
        <span
          className={`relative grid size-8 place-items-center rounded-lg transition-colors ${
            tab.active ? 'border border-border/80 bg-bp-surface text-foreground' : 'text-muted-foreground hover:bg-foreground/[0.06]'
          }`}
        >
          <TabIcon tab={tab} />
          {(isAgent || isHandoff) && (
            <span className={`bp-pulse absolute -top-0.5 -right-0.5 size-2 rounded-full ${isAgent ? 'bg-bp-agent' : 'bg-bp-handoff'}`} />
          )}
        </span>
      </button>
    )
  }

  return (
    <div
      title={tab.title || i18n.t('shell.tabs.untitled')}
      draggable
      className={`group mx-2 flex h-8 items-center gap-2 rounded-lg px-2 transition-colors ${
        tab.active
          ? 'border border-border/80 bg-bp-surface font-medium text-foreground'
          : 'text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground'
      }`}
      onClick={() => void window.browser.activateTab(tab.id)}
      onContextMenu={openMenu}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', tab.id)
        event.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.stopPropagation()
        const tabId = event.dataTransfer.getData('text/plain')
        if (tabId && tabId !== tab.id) void window.browser.assignGroup({ tabId, groupId: tab.groupId })
      }}
    >
      <button type="button" className="flex min-w-0 flex-1 items-center gap-2 border-0 bg-transparent p-0 text-left">
        <TabIcon tab={tab} />
        <span className="min-w-0 flex-1 truncate text-[12.5px]">{tab.title || i18n.t('shell.tabs.untitled')}</span>
      </button>
      {(isAgent || isHandoff) && (
        <span className={`bp-pulse size-2 shrink-0 rounded-full ${isAgent ? 'bg-bp-agent' : 'bg-bp-handoff'}`} />
      )}
      <Button
        variant="ghost"
        size="icon-xs"
        title={i18n.t('shell.common.close')}
        className={`size-5 rounded-md ${tab.active ? 'opacity-80 hover:opacity-100' : 'invisible group-hover:visible'}`}
        onClick={(event) => {
          event.stopPropagation()
          void window.browser.closeTab(tab.id)
        }}
      >
        <X className="size-3" />
      </Button>
    </div>
  )
}

function TabIcon({ tab }: { tab: TabInfo }) {
  const [broken, setBroken] = useState(false)
  if (tab.kind === 'settings') return <Settings className="size-3.5 shrink-0 text-muted-foreground" />
  if (tab.kind === 'market' || tab.kind === 'workflow') return <Workflow className="size-3.5 shrink-0 text-bp-agent" />
  if (tab.kind === 'downloads') return <Download className="size-3.5 shrink-0 text-muted-foreground" />
  if (tab.kind === 'runs') return <Activity className="size-3.5 shrink-0 text-muted-foreground" />
  if (tab.kind === 'history') return <Clock3 className="size-3.5 shrink-0 text-muted-foreground" />
  if (tab.kind === 'bookmarks') return <Bookmark className="size-3.5 shrink-0 text-amber-500" />
  if (tab.hibernated) return <Moon className="size-3.5 shrink-0 text-muted-foreground/75" />
  if (tab.favicon && !broken) {
    return <img key={tab.favicon} src={tab.favicon} alt="" className="size-4 shrink-0 rounded-[4px] object-cover" onError={() => setBroken(true)} />
  }
  return (
    <span className="grid size-4 shrink-0 place-items-center rounded-[4px] bg-secondary text-[10px] font-medium text-secondary-foreground">
      {(tab.title || i18n.t('shell.tabs.untitledShort')).slice(0, 1)}
    </span>
  )
}
