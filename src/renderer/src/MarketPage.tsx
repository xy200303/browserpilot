import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { ArrowLeft, Briefcase, ChartColumn, Download, FileArchive, Globe, Play, Plus, Search, Trash2, Type, Upload, Workflow, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import type { UiState } from '../../shared/types'
import { formatMatchSummary } from '../../shared/workflow-match'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { StatefulLabel } from '@/components/ui/stateful-label'
import { WorkflowUse } from './Market'
import { WorkflowMark } from './WorkflowMark'
import i18n from './i18n'

type MarketItem = {
  slug: string
  name: string
  description: string
  author: string
  category: string
  site: string
  icon: string
  file: string
}

type SavedWorkflow = UiState['workflows'][number]

const marks: Record<string, typeof Globe> = {
  'open-page': Globe,
  'page-title': Type,
  'boss-apply': Briefcase,
  'guba-collect': ChartColumn
}

function explain(reason: unknown, fallback: string): string {
  const raw = reason instanceof Error ? reason.message : fallback
  return raw.replace(/^Error invoking remote method '[^']+': Error: /, '') || fallback
}

function hit(query: string, name: string, description: string): boolean {
  const text = query.trim().toLowerCase()
  if (!text) return true
  return `${name} ${description}`.toLowerCase().includes(text)
}

function savedDescription(workflow: SavedWorkflow, listed?: MarketItem): string {
  return listed?.description || workflow.remark || workflow.params.map((param) => param.name).join(', ') || i18n.t('marketPage.noDescription')
}

const ALL_CATEGORY = '__all__'

export function MarketPage({ state: external }: { state?: UiState }) {
  const pageRef = useRef<HTMLDivElement>(null)
  const [local, setLocal] = useState<UiState | null>(null)
  const [items, setItems] = useState<MarketItem[]>([])
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [listError, setListError] = useState('')
  const [importError, setImportError] = useState('')
  const [category, setCategory] = useState(ALL_CATEGORY)
  const [query, setQuery] = useState('')
  const [installedOnly, setInstalledOnly] = useState(() => Boolean((external?.workflows.length ?? 0) > 0))
  const [catalogLoading, setCatalogLoading] = useState(true)
  const tabChosenRef = useRef(false)
  const [importOpen, setImportOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<SavedWorkflow | null>(null)
  const [deleteError, setDeleteError] = useState('')
  const [picked, setPicked] = useState<{ kind: 'saved' | 'catalog'; id: string } | null>(null)
  const loadSeqRef = useRef(0)

  const load = (): void => {
    const seq = ++loadSeqRef.current
    setCatalogLoading(true)
    void window.browser
      .listMarket()
      .then((result) => {
        if (seq !== loadSeqRef.current) return
        setItems(result.items)
        setListError('')
        setCatalogLoading(false)
      })
      .catch((reason: unknown) => {
        if (seq !== loadSeqRef.current) return
        setListError(explain(reason, i18n.t('marketPage.catalogError')))
        setCatalogLoading(false)
      })
  }

  useEffect(() => {
    if (external) return
    void window.browser.getState().then(setLocal)
    return window.browser.onState(setLocal)
  }, [external])

  useEffect(() => {
    const count = (external ?? local)?.workflows.length ?? 0
    if (!tabChosenRef.current && count > 0) {
      setInstalledOnly(true)
    }
  }, [external, local])

  useEffect(() => {
    load()
    return () => {
      loadSeqRef.current += 1
    }
  }, [])

  const state = external ?? local
  const saved = state?.workflows ?? []
  const savedNames = new Set(saved.map((item) => item.name))
  const categories = [
    ALL_CATEGORY,
    ...[...items.map((item) => item.category), ...saved.map((item) => item.category)]
      .filter((c) => Boolean(c && c.trim()))
      .filter((name, index, list) => list.indexOf(name) === index)
  ]
  const inCategory = category === ALL_CATEGORY ? items : items.filter((item) => item.category === category)
  const savedVisible = (
    category === ALL_CATEGORY
      ? saved
      : saved.filter((workflow) => workflow.category === category || items.some((item) => item.name === workflow.name && item.category === category))
  ).filter((workflow) => {
    const listed = items.find((item) => item.name === workflow.name)
    const taskNames = (workflow.tasks ?? []).map((t) => `${t.name} ${t.description}`).join(' ')
    return hit(query, workflow.name, `${savedDescription(workflow, listed)} ${taskNames}`)
  })
  const catalog = inCategory.filter((item) => !savedNames.has(item.name) && hit(query, item.name, item.description))
  const catalogItem = picked?.kind === 'catalog' ? items.find((item) => item.slug === picked.id) : undefined
  const savedItem = picked?.kind === 'saved' ? saved.find((item) => item.id === picked.id) : undefined
  const installed = catalogItem ? saved.find((workflow) => workflow.name === catalogItem.name) : undefined
  const visible = installedOnly ? savedVisible : catalog

  const install = (input: { file?: string; url?: string; slug?: string }, key: string) => {
    if (busy) return
    setBusy(key)
    setImportError('')
    setNotice('')
    void window.browser
      .installMarket(input)
      .then((savedName) => {
        setNotice(i18n.t('marketPage.installedNotice', { name: savedName.name }))
        setImportOpen(false)
        setInstalledOnly(true)
        setQuery('')
      })
      .catch((reason: unknown) => {
        setImportError(explain(reason, i18n.t('marketPage.installFailed')))
      })
      .finally(() => setBusy(''))
  }

  const bringIn = (): void => {
    if (busy) return
    setBusy('local')
    setImportError('')
    setNotice('')
    void window.browser
      .importWorkflow()
      .then((result) => {
        if (result.canceled || !result.name) return
        setNotice(i18n.t('marketPage.importedNotice', { name: result.name }))
        setImportOpen(false)
        setInstalledOnly(true)
        setQuery('')
      })
      .catch((reason: unknown) => {
        setImportError(explain(reason, i18n.t('marketPage.importFailed')))
      })
      .finally(() => setBusy(''))
  }

  const bringInFile = (file: File): void => {
    if (busy) return
    if (!/\.zip$/i.test(file.name)) {
      setImportError(i18n.t('marketPage.onlyZipError'))
      return
    }
    setBusy('local')
    setImportError('')
    setNotice('')
    void file
      .arrayBuffer()
      .then((buf) => window.browser.importWorkflowBytes({ bytes: new Uint8Array(buf), name: file.name }))
      .then((result) => {
        setNotice(i18n.t('marketPage.importedNotice', { name: result.name }))
        setImportOpen(false)
        setInstalledOnly(true)
        setQuery('')
      })
      .catch((reason: unknown) => {
        setImportError(explain(reason, i18n.t('marketPage.importFailed')))
      })
      .finally(() => setBusy(''))
  }

  if (savedItem) {
    return (
      <SavedDetail
        workflow={savedItem}
        state={state}
        notice={notice}
        onBack={() => {
          setPicked(null)
          setNotice('')
        }}
        onDeleted={() => {
          setNotice(i18n.t('marketPage.deletedNotice', { name: savedItem.name }))
          setPicked(null)
        }}
      />
    )
  }

  if (catalogItem) {
    return (
      <MarketDetail
        item={catalogItem}
        installed={installed}
        state={state}
        busy={busy === catalogItem.slug}
        notice={notice}
        error={importError}
        onBack={() => {
          setPicked(null)
          setNotice('')
          setImportError('')
        }}
        onInstall={() => install({ file: catalogItem.file, slug: catalogItem.slug }, catalogItem.slug)}
      />
    )
  }

  return (
    <div ref={pageRef} className="relative flex h-full flex-col bg-bp-canvas text-foreground">
      <div className="border-b border-border/80 bg-bp-surface/70 px-6 py-4">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
          <SegmentedControl
            value={installedOnly ? 'installed' : 'catalog'}
            onValueChange={(next) => {
              tabChosenRef.current = true
              setInstalledOnly(next === 'installed')
            }}
            options={[
              { value: 'catalog', label: i18n.t('marketPage.catalog') },
              {
                value: 'installed',
                label: (
                  <>
                    <span>{i18n.t('marketPage.installedOnly')}</span>
                    <span className="rounded-full bg-bp-agent/15 px-1.5 py-0 font-mono text-[10px] tabular-nums text-bp-agent">
                      {saved.length}
                    </span>
                  </>
                )
              }
            ]}
          />

          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={i18n.t('marketPage.searchPlaceholder')}
              className="search-field h-9 pl-9"
            />
          </div>

          <Button
            type="button"
            size="sm"
            className="h-9 gap-1.5"
            onClick={() => {
              setImportError('')
              setImportOpen(true)
            }}
          >
            <Upload className="size-3.5" />
            {i18n.t('marketPage.import')}
          </Button>
        </div>
      </div>

      <div className="bp-scroll-page min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-wrap items-center gap-1.5 pb-4">
            {categories.map((name) => {
              const active = category === name
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setCategory(name)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-bp-agent bg-bp-agent/12 text-bp-agent'
                      : 'border-border bg-bp-surface text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground'
                  }`}
                >
                  {name === ALL_CATEGORY ? i18n.t('marketPage.all') : name}
                </button>
              )
            })}
          </div>

          {notice && (
            <div className="mb-4 rounded-xl border border-bp-success/30 bg-bp-success/10 px-3.5 py-2 text-xs font-medium text-bp-success">
              {notice}
            </div>
          )}
          {!installedOnly && listError && (
            <div className="mb-4 rounded-xl border border-border bg-bp-surface px-3.5 py-2.5 text-xs text-muted-foreground">
              {listError}
            </div>
          )}

          {!installedOnly && catalogLoading && visible.length === 0 && (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-36 animate-pulse rounded-2xl border border-border bg-bp-surface p-4" />
              ))}
            </div>
          )}

          {visible.length === 0 && (installedOnly || (!catalogLoading && !listError)) && (
            <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-border bg-bp-surface py-16 text-center">
              <Workflow className="size-6 text-muted-foreground/50" />
              <p className="text-sm font-medium text-muted-foreground">
                {query.trim()
                  ? i18n.t('marketPage.noMatch')
                  : installedOnly
                    ? i18n.t('marketPage.noneInstalled')
                    : i18n.t('marketPage.noneAvailable')}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {installedOnly
                ? savedVisible.map((workflow) => {
                  const listed = items.find((item) => item.name === workflow.name)
                  const site = workflow.site || listed?.site || ''
                  const matchLabel = formatMatchSummary(workflow.matches)
                  const scopeBadge =
                    workflow.targetMode === 'pure'
                      ? i18n.t('workflow.target.badgePure')
                      : workflow.targetMode === 'new-tab'
                        ? i18n.t('workflow.target.badgeNewTab')
                        : matchLabel === '<all_urls>'
                          ? i18n.t('workflow.target.badgeAllPages')
                          : matchLabel || i18n.t('workflow.target.badgeActivePage')
                  const taskCount = workflow.tasks?.length ?? 1
                  const cardBadge =
                    taskCount > 1
                      ? `${i18n.t('market.tasksCount', { count: taskCount })} · v${workflow.version}`
                      : `${scopeBadge} · v${workflow.version}`
                  return (
                    <FlowCard
                      key={workflow.id}
                      name={workflow.name}
                      description={savedDescription(workflow, listed)}
                      icon={workflow.icon || listed?.icon}
                      site={site || (matchLabel && matchLabel !== '<all_urls>' ? matchLabel : '')}
                      badge={cardBadge}
                      taskLabels={taskCount > 1 ? workflow.tasks.map((t) => t.name) : undefined}
                      mark={<Workflow className="size-4" />}
                      installed
                      onOpen={() => {
                        setNotice('')
                        setPicked({ kind: 'saved', id: workflow.id })
                      }}
                      onRemove={() => {
                        setDeleteError('')
                        setPendingDelete(workflow)
                      }}
                    />
                  )
                })
              : catalog.map((item) => (
                  <FlowCard
                    key={item.slug}
                    name={item.name}
                    description={item.description}
                    icon={item.icon}
                    site={item.site}
                    badge={item.category}
                    mark={<MarkIcon slug={item.slug} />}
                    busy={busy === item.slug}
                    onOpen={() => {
                      setNotice('')
                      setImportError('')
                      setPicked({ kind: 'catalog', id: item.slug })
                    }}
                    onInstall={() => install({ file: item.file, slug: item.slug }, item.slug)}
                  />
                ))}
          </div>
        </div>
      </div>

      {pageRef.current && (
        <ImportDialog
          container={pageRef.current}
          open={importOpen}
          busyUrl={busy === 'url'}
          busyLocal={busy === 'local'}
          error={importError}
          onOpenChange={setImportOpen}
          onUrl={(url) => install({ url }, 'url')}
          onLocal={bringIn}
          onDropFile={bringInFile}
        />
      )}
      {pageRef.current && (
        <DeleteDialog
          container={pageRef.current}
          open={pendingDelete !== null}
          name={pendingDelete?.name ?? ''}
          busy={busy === 'delete'}
          error={deleteError}
          onOpenChange={(open) => {
            if (!open) setPendingDelete(null)
          }}
          onConfirm={() => {
            if (!pendingDelete) return
            const target = pendingDelete
            setBusy('delete')
            setDeleteError('')
            void window.browser
              .deleteWorkflow(target.id)
              .then(() => {
                setNotice(i18n.t('marketPage.deletedNotice', { name: target.name }))
                setPendingDelete(null)
              })
              .catch((reason: unknown) => {
                setDeleteError(explain(reason, i18n.t('marketPage.deleteFailed')))
              })
              .finally(() => setBusy(''))
          }}
        />
      )}
    </div>
  )
}

function MarkIcon({ slug }: { slug: string }) {
  const Mark = marks[slug] ?? Globe
  return <Mark className="size-4" />
}

function hostText(site?: string): string {
  if (!site) return ''
  try {
    return new URL(site.startsWith('http') ? site : `https://${site}`).hostname.replace(/^www\./, '')
  } catch {
    return site
  }
}

function FlowCard({
  name,
  description,
  icon,
  site,
  badge,
  taskLabels,
  mark,
  busy,
  installed,
  onOpen,
  onInstall,
  onRemove
}: {
  name: string
  description: string
  icon?: string
  site?: string
  badge?: string
  taskLabels?: string[]
  mark: ReactNode
  busy?: boolean
  installed?: boolean
  onOpen: () => void
  onInstall?: () => void
  onRemove?: () => void
}) {
  const host = hostText(site)
  return (
    <article className="group flex flex-col justify-between rounded-2xl border border-border bg-bp-surface p-4">
      <div className="flex items-start gap-3">
        <button
          type="button"
          className="rounded-xl border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          onClick={onOpen}
          aria-label={name}
        >
          <WorkflowMark icon={icon} site={site}>
            {mark}
          </WorkflowMark>
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="min-w-0 flex-1 truncate rounded-sm border-0 bg-transparent p-0 text-left text-sm font-semibold text-foreground transition-colors outline-none hover:text-bp-agent focus-visible:text-bp-agent focus-visible:ring-2 focus-visible:ring-ring/50"
              onClick={onOpen}
            >
              {name}
            </button>
            {badge && (
              <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
                {badge}
              </span>
            )}
          </div>
          {host && <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{host}</div>}
          <button
            type="button"
            className="mt-1.5 line-clamp-2 w-full rounded-sm border-0 bg-transparent p-0 text-left text-xs leading-relaxed text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
            onClick={onOpen}
          >
            {description || i18n.t('marketPage.noDescription')}
          </button>
          {taskLabels && taskLabels.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {taskLabels.slice(0, 3).map((label) => (
                <span
                  key={label}
                  className="rounded-md bg-bp-canvas px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground"
                >
                  {label}
                </span>
              ))}
              {taskLabels.length > 3 && (
                <span className="rounded-md bg-bp-canvas px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-muted-foreground">
                  +{taskLabels.length - 3}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <div>
          {onRemove && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:text-destructive focus-visible:opacity-100"
              title={i18n.t('marketPage.delete')}
              aria-label={i18n.t('marketPage.delete')}
              onClick={onRemove}
            >
              <Trash2 className="size-3.5" />
            </Button>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {onInstall && (
            <Button type="button" variant="secondary" size="xs" className="gap-1" disabled={busy} onClick={onInstall}>
              <StatefulLabel
                active={busy ? 'busy' : 'idle'}
                items={[
                  {
                    key: 'idle',
                    content: (
                      <>
                        <Plus className="size-3" />
                        {i18n.t('marketPage.install')}
                      </>
                    )
                  },
                  { key: 'busy', content: i18n.t('marketPage.installing') }
                ]}
              />
            </Button>
          )}
          {installed && (
            <Button type="button" variant="secondary" size="xs" className="gap-1" onClick={onOpen}>
              <Play className="size-3 fill-current" />
              {i18n.t('market.run')}
            </Button>
          )}
        </div>
      </div>
    </article>
  )
}

function DeleteDialog({
  container,
  open,
  name,
  busy,
  error,
  onOpenChange,
  onConfirm
}: {
  container: HTMLElement
  open: boolean
  name: string
  busy: boolean
  error: string
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={container}>
        <Dialog.Overlay className="absolute inset-0 z-20 bg-black/35 dark:bg-black/55" />
        <Dialog.Content
          data-origin="center"
          className="bp-popup-shadow bp-pop-in absolute top-1/2 left-1/2 z-20 w-[min(24rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-bp-elevated p-5 text-foreground"
        >
          <Dialog.Title className="text-base font-semibold">{i18n.t('marketPage.deleteTitle')}</Dialog.Title>
          <Dialog.Description className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {i18n.t('marketPage.deleteDetail', { name })}
          </Dialog.Description>
          {error && <p className="mt-3 text-xs text-destructive">{error}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              {i18n.t('shell.common.cancel')}
            </Button>
            <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={onConfirm}>
              <StatefulLabel
                active={busy ? 'busy' : 'idle'}
                items={[
                  { key: 'idle', content: i18n.t('marketPage.delete') },
                  { key: 'busy', content: i18n.t('marketPage.deleting') }
                ]}
              />
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function ImportDialog({
  container,
  open,
  busyUrl,
  busyLocal,
  error,
  onOpenChange,
  onUrl,
  onLocal,
  onDropFile
}: {
  container: HTMLElement
  open: boolean
  busyUrl: boolean
  busyLocal: boolean
  error: string
  onOpenChange: (open: boolean) => void
  onUrl: (url: string) => void
  onLocal: () => void
  onDropFile: (file: File) => void
}) {
  const [url, setUrl] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const dragDepthRef = useRef(0)

  useEffect(() => {
    if (!open) {
      dragDepthRef.current = 0
      setDragActive(false)
    }
  }, [open])

  const onDragEnter = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current += 1
    if (dragDepthRef.current === 1) setDragActive(true)
  }

  const onDragOver = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'copy'
  }

  const onDragLeave = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setDragActive(false)
  }

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = 0
    setDragActive(false)
    const file = event.dataTransfer.files?.[0]
    if (file) onDropFile(file)
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={container}>
        <Dialog.Overlay className="absolute inset-0 z-20 bg-black/35 dark:bg-black/55" />
        <Dialog.Content
          data-origin="center"
          className="bp-popup-shadow bp-pop-in absolute top-1/2 left-1/2 z-20 w-[min(28rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-bp-elevated p-5 text-foreground"
        >
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="text-base font-semibold">{i18n.t('marketPage.importTitle')}</Dialog.Title>
            <Dialog.Close
              className="grid size-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-bp-surface-hover hover:text-foreground"
              aria-label={i18n.t('shell.common.close')}
            >
              <X className="size-4" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="mt-1 text-xs text-muted-foreground">{i18n.t('marketPage.importDetail')}</Dialog.Description>

          <div className="mt-4 grid gap-1.5">
            <Label className="text-xs text-muted-foreground">{i18n.t('marketPage.importLocal')}</Label>
            <div
              role="button"
              tabIndex={busyLocal ? -1 : 0}
              aria-disabled={busyLocal}
              onClick={() => {
                if (!busyLocal) onLocal()
              }}
              onKeyDown={(event) => {
                if (busyLocal) return
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onLocal()
                }
              }}
              onDragEnter={onDragEnter}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              className={`grid cursor-pointer place-items-center gap-1.5 rounded-xl border-[1.5px] border-dashed px-4 py-6 text-center transition-colors outline-none select-none focus-visible:border-bp-agent focus-visible:ring-3 focus-visible:ring-bp-agent/15 ${
                dragActive
                  ? 'border-bp-agent bg-bp-agent/10 text-bp-agent'
                  : 'border-border bg-bp-canvas/70 hover:border-bp-agent/60 hover:bg-bp-surface-hover/70'
              } ${busyLocal ? 'pointer-events-none opacity-60' : ''}`}
            >
              <span
                className={`grid size-9 place-items-center rounded-xl transition-colors ${
                  dragActive ? 'bg-bp-agent/18 text-bp-agent' : 'bg-bp-surface text-bp-agent shadow-2xs'
                }`}
              >
                <FileArchive className="size-4" />
              </span>
              <span className="text-xs font-medium text-foreground">
                {busyLocal
                  ? i18n.t('marketPage.importing')
                  : dragActive
                    ? i18n.t('marketPage.dropActive')
                    : i18n.t('marketPage.dropIdle')}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">{i18n.t('marketPage.dropFormat')}</span>
            </div>
          </div>

          <form
            className="mt-4 grid gap-1.5"
            onSubmit={(event) => {
              event.preventDefault()
              if (!url.trim() || busyUrl) return
              onUrl(url.trim())
            }}
          >
            <Label className="text-xs text-muted-foreground">{i18n.t('marketPage.importOnline')}</Label>
            <div className="flex gap-2">
              <Input
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing && event.key === 'Enter') {
                    event.preventDefault()
                  }
                }}
                placeholder={i18n.t('marketPage.importUrlPlaceholder')}
                className="search-field min-w-0 flex-1"
              />
              <Button type="submit" variant="secondary" size="sm" disabled={busyUrl || !url.trim()}>
                <StatefulLabel
                  active={busyUrl ? 'busy' : 'idle'}
                  items={[
                    { key: 'idle', content: i18n.t('marketPage.install') },
                    { key: 'busy', content: i18n.t('marketPage.installing') }
                  ]}
                />
              </Button>
            </div>
          </form>

          {error && <p className="mt-3 text-xs text-destructive">{error}</p>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function MarketDetail({
  item,
  installed,
  state,
  busy,
  notice,
  error,
  onBack,
  onInstall
}: {
  item: MarketItem
  installed: SavedWorkflow | undefined
  state: UiState | null
  busy: boolean
  notice: string
  error: string
  onBack: () => void
  onInstall: () => void
}) {
  const source = markSource(item, installed)
  return (
    <div className="bp-scroll-page h-full overflow-y-auto bg-bp-canvas text-foreground">
      <div className="border-b border-border/80 bg-bp-surface/70 px-6 py-3">
        <div className="mx-auto max-w-3xl">
          <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={onBack}>
            <ArrowLeft className="size-4" />
            {i18n.t('marketPage.back')}
          </Button>
        </div>
      </div>
      <div className="mx-auto grid max-w-3xl gap-5 px-6 py-6">
        <div className="flex items-start gap-3.5 rounded-2xl border border-border bg-bp-surface p-5">
          <WorkflowMark icon={source.icon} site={source.site} large>
            <MarkIcon slug={item.slug} />
          </WorkflowMark>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-semibold">{item.name}</h1>
              <span className="rounded-md bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                {item.category}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{item.author}</p>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{item.description}</p>
            {!installed && (
              <div className="mt-4">
                <Button type="button" size="sm" disabled={busy} onClick={onInstall}>
                  <StatefulLabel
                    active={busy ? 'busy' : 'idle'}
                    items={[
                      { key: 'idle', content: i18n.t('marketPage.install') },
                      { key: 'busy', content: i18n.t('marketPage.installing') }
                    ]}
                  />
                </Button>
              </div>
            )}
          </div>
        </div>
        {installed && <SavedActions workflow={installed} state={state} />}
        {notice && <p className="text-xs text-bp-success">{notice}</p>}
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </div>
  )
}

function markSource(item: MarketItem, local?: SavedWorkflow): { icon: string; site: string } {
  const fromLocal = local ? local.site : ''
  return { icon: local?.icon || item.icon, site: fromLocal || item.site }
}

function SavedDetail({
  workflow,
  state,
  notice,
  onBack,
  onDeleted
}: {
  workflow: SavedWorkflow
  state: UiState | null
  notice: string
  onBack: () => void
  onDeleted: () => void
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <div ref={rootRef} className="bp-scroll-page relative h-full overflow-y-auto bg-bp-canvas text-foreground">
      <div className="border-b border-border/80 bg-bp-surface/70 px-6 py-3">
        <div className="mx-auto max-w-3xl">
          <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={onBack}>
            <ArrowLeft className="size-4" />
            {i18n.t('marketPage.back')}
          </Button>
        </div>
      </div>
      <div className="mx-auto grid max-w-3xl gap-4 px-6 py-6">
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-border bg-bp-surface p-5">
          <div className="flex min-w-0 items-start gap-3.5">
            <WorkflowMark icon={workflow.icon} site={workflow.site} large>
              <Workflow className="size-5" />
            </WorkflowMark>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-semibold">{workflow.name}</h1>
                <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground">
                  v{workflow.version}
                </span>
                {workflow.category && (
                  <span className="rounded-md bg-bp-agent/12 px-1.5 py-0.5 text-[10.5px] font-medium text-bp-agent">
                    {workflow.category}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {workflow.remark || workflow.params.map((param) => param.name).join(', ') || i18n.t('marketPage.noDescription')}
              </p>
            </div>
          </div>
          <SavedHeaderButtons
            workflow={workflow}
            onDelete={() => {
              setError('')
              setAsk(true)
            }}
          />
        </div>
        <WorkflowUse workflow={workflow} state={state} />
        {notice && <p className="text-xs text-muted-foreground">{notice}</p>}
      </div>
      {rootRef.current && (
        <DeleteDialog
          container={rootRef.current}
          open={ask}
          name={workflow.name}
          busy={busy}
          error={error}
          onOpenChange={setAsk}
          onConfirm={() => {
            setBusy(true)
            setError('')
            void window.browser
              .deleteWorkflow(workflow.id)
              .then(() => onDeleted())
              .catch((reason: unknown) => {
                setError(explain(reason, i18n.t('marketPage.deleteFailed')))
              })
              .finally(() => setBusy(false))
          }}
        />
      )}
    </div>
  )
}

function SavedHeaderButtons({ workflow, onDelete }: { workflow: SavedWorkflow; onDelete?: () => void }) {
  const [notice, setNotice] = useState('')
  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1"
          onClick={() => {
            void window.browser
              .exportWorkflow(workflow.id)
              .then((result) => {
                if (!result.canceled && result.path) setNotice(i18n.t('marketPage.exportedNotice', { name: result.name }))
              })
              .catch((reason: unknown) => {
                setNotice(explain(reason, i18n.t('marketPage.exportFailed')))
              })
          }}
        >
          <Download className="size-3.5" />
          {i18n.t('marketPage.export')}
        </Button>
        {onDelete && (
          <Button type="button" variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={onDelete}>
            {i18n.t('marketPage.delete')}
          </Button>
        )}
      </div>
      {notice && <p className="text-[11px] text-muted-foreground">{notice}</p>}
    </div>
  )
}

function SavedActions({ workflow, state }: { workflow: SavedWorkflow; state: UiState | null }) {
  return (
    <>
      <div className="flex justify-end">
        <SavedHeaderButtons workflow={workflow} />
      </div>
      <WorkflowUse workflow={workflow} state={state} />
    </>
  )
}
