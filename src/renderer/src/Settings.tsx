import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Info,
  KeyRound,
  Layers,
  Monitor,
  Moon,
  Plus,
  Radio,
  Search,
  Shield,
  SlidersHorizontal,
  Sun,
  X
} from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useTranslation } from 'react-i18next'
import {
  searchEngines,
  type LanguageSetting,
  type PasswordEntry,
  type SearchEngineId,
  type TabLayout,
  type ThemeSetting,
  type UiState
} from '../../shared/types'
import { SearchEngineIcon } from '@/components/SearchEngineIcon'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MiddleTruncate } from '@/components/ui/middle-truncate'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { StatefulLabel } from '@/components/ui/stateful-label'
import { Switch } from '@/components/ui/switch'
import { cn } from 'cn'
import { envAccentColor } from './theme'
import i18n from './i18n'

const sections = ['env', 'net', 'general', 'passwords', 'privacy', 'about'] as const
type Section = (typeof sections)[number]
type Env = UiState['envs'][number]

const icons = {
  env: Layers,
  net: Radio,
  general: SlidersHorizontal,
  passwords: KeyRound,
  privacy: Shield,
  about: Info
}

export function SettingsPage({ state: external }: { state?: UiState }) {
  const requested = new URLSearchParams(window.location.search).get('section')
  const legacy: Record<string, Section> = { 环境: 'env', 抓包: 'net', 通用: 'general', 密码: 'passwords', 隐私: 'privacy', 关于: 'about' } // i18n-ignore 兼容旧链接
  const initial = sections.find((item) => item === requested) ?? legacy[requested ?? ''] ?? 'env'
  const [local, setLocal] = useState<UiState | null>(null)
  useEffect(() => {
    if (external) return
    void window.browser.getState().then(setLocal)
    return window.browser.onState(setLocal)
  }, [external])
  const state = external ?? local
  if (!state) return <div className="h-full bg-bp-canvas" />
  return <SettingsShell state={state} initial={initial} />
}

function SettingsShell({ state, initial }: { state: UiState; initial: Section }) {
  const { t } = useTranslation()
  const [section, setSection] = useState<Section>(initial)
  const envColor = envAccentColor(state.envId)

  return (
    <div className="flex h-full bg-bp-canvas text-sm text-foreground">
      <nav className="flex w-52 shrink-0 flex-col gap-1 border-r border-border/80 bg-bp-surface/75 p-3">
        <div className="px-2.5 pt-1 pb-2">
          <div className="text-sm font-semibold text-foreground">{t('settings.title')}</div>
          <div className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/80 bg-bp-canvas px-2 py-0.5 text-[11px] text-muted-foreground">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: envColor }} />
            <span className="truncate">{state.envName}</span>
          </div>
        </div>

        {sections.map((item) => {
          const Icon = icons[item]
          const active = section === item
          const count = item === 'env' ? state.envs.length : item === 'net' && state.captures.length > 0 ? state.captures.length : 0
          return (
            <button
              key={item}
              type="button"
              onClick={() => setSection(item)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] transition-colors',
                active
                  ? 'bg-bp-agent/12 font-semibold text-bp-agent'
                  : 'text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground'
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{t(`settings.sections.${item}`)}</span>
              {count > 0 && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0 font-mono text-[10px] tabular-nums',
                    active ? 'bg-bp-agent/18 text-bp-agent' : 'bg-secondary text-muted-foreground'
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      <div className="bp-scroll-page min-h-0 min-w-0 flex-1 overflow-y-auto">
        {section === 'env' && <EnvPage state={state} />}
        {section === 'net' && <Captures state={state} />}
        {section === 'general' && <General state={state} />}
        {section === 'passwords' && <Passwords state={state} />}
        {section === 'privacy' && <Privacy state={state} />}
        {section === 'about' && <About state={state} />}
      </div>
    </div>
  )
}

function PageHeader({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 pb-1">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold text-foreground">{title}</h1>
        {detail && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{detail}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

function SurfaceCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('divide-y divide-border/70 overflow-hidden rounded-2xl border border-border bg-bp-surface', className)}>
      {children}
    </div>
  )
}

function EnvPage({ state }: { state: UiState }) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const env = state.envs.find((item) => item.id === picked)

  if (env) return <EnvDetail env={env} onBack={() => setPicked(null)} />

  const envs = state.envs.filter((item) =>
    hit(query, `${item.name} ${item.remark} ${item.id} ${item.sites.map((site) => site.domain).join(' ')}`)
  )

  return (
    <div className="mx-auto grid max-w-4xl gap-5 px-6 py-6">
      <PageHeader
        title={i18n.t('settings.env.title')}
        detail={i18n.t('settings.env.detail')}
        action={
          <Button type="button" size="sm" className="gap-1.5" onClick={() => setCreateOpen(true)}>
            <Plus className="size-3.5" />
            {i18n.t('settings.env.new')}
          </Button>
        }
      />

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={i18n.t('settings.env.search')}
          className="search-field h-9 pl-9"
        />
      </div>

      {envs.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-bp-surface py-14 text-center text-sm text-muted-foreground">
          {query.trim() ? i18n.t('settings.env.noMatch') : i18n.t('settings.env.empty')}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {envs.map((item) => {
          const accent = envAccentColor(item.id)
          const isCurrent = item.id === state.envId
          return (
            <article
              key={item.id}
              className={cn(
                'flex flex-col justify-between rounded-2xl border bg-bp-surface p-4',
                isCurrent ? 'border-bp-agent/40' : 'border-border'
              )}
            >
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  className="rounded-xl border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  onClick={() => setPicked(item.id)}
                  aria-label={item.name}
                >
                  <EnvMark color={accent}>{item.name.slice(0, 1) || i18n.t('settings.env.initial')}</EnvMark>
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate rounded-sm border-0 bg-transparent p-0 text-left text-sm font-semibold text-foreground transition-colors outline-none hover:text-bp-agent focus-visible:text-bp-agent focus-visible:ring-2 focus-visible:ring-ring/50"
                      onClick={() => setPicked(item.id)}
                    >
                      {item.name}
                    </button>
                    <EnvStatusPill env={item} />
                  </div>
                  <button
                    type="button"
                    className="mt-1 line-clamp-2 w-full rounded-sm border-0 bg-transparent p-0 text-left text-xs leading-relaxed text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                    onClick={() => setPicked(item.id)}
                  >
                    {item.remark || (item.sites.length ? i18n.t('settings.env.sites', { count: item.sites.length }) : i18n.t('settings.env.noSites'))}
                  </button>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 flex-wrap gap-1">
                  {item.sites.slice(0, 2).map((s) => (
                    <span key={s.domain} className="max-w-28 truncate rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      {s.domain}
                    </span>
                  ))}
                  {item.sites.length > 2 && (
                    <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      +{item.sites.length - 2}
                    </span>
                  )}
                  {item.sites.length === 0 && <span className="font-mono text-[10.5px] text-muted-foreground/75">{item.id}</span>}
                </div>
                <Button type="button" variant="outline" size="xs" onClick={() => void window.browser.openEnv(item.id)}>
                  {item.windowOpen ? i18n.t('settings.env.show') : i18n.t('settings.env.open')}
                </Button>
              </div>
            </article>
          )
        })}
      </div>

      <CreateEnvDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  )
}

function EnvStatusPill({ env }: { env: Env }) {
  if (env.windowOpen && !env.headless) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-bp-success/12 px-2 py-0.5 text-[10.5px] font-medium text-bp-success">
        <span className="size-1.5 rounded-full bg-bp-success" />
        {i18n.t('settings.env.headed')}
      </span>
    )
  }
  if (env.windowOpen && env.headless) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-bp-agent/12 px-2 py-0.5 text-[10.5px] font-medium text-bp-agent">
        <span className="size-1.5 rounded-full bg-bp-agent" />
        {i18n.t('settings.env.headless')}
      </span>
    )
  }
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-secondary px-2 py-0.5 text-[10.5px] text-muted-foreground">
      {i18n.t('settings.env.notOpen')}
    </span>
  )
}

function hit(query: string, text: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return text.toLowerCase().includes(needle)
}

function EnvDetail({ env, onBack }: { env: Env; onBack: () => void }) {
  const [name, setName] = useState(env.name)
  const [remark, setRemark] = useState(env.remark)
  const [ask, setAsk] = useState(false)
  useEffect(() => {
    setName(env.name)
    setRemark(env.remark)
  }, [env.id, env.name, env.remark])
  const accent = envAccentColor(env.id)

  return (
    <div className="mx-auto grid max-w-3xl gap-5 px-6 py-6">
      <div>
        <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={onBack}>
          <ArrowLeft className="size-4" />
          {i18n.t('settings.env.back')}
        </Button>
      </div>

      <div className="grid gap-4 rounded-2xl border border-border bg-bp-surface p-5">
        <div className="flex items-start gap-3.5">
          <EnvMark color={accent} large>
            {env.name.slice(0, 1) || i18n.t('settings.env.initial')}
          </EnvMark>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-semibold">{env.name}</h1>
              <EnvStatusPill env={env} />
            </div>
            <p className="mt-1 font-mono text-xs text-muted-foreground">{env.id}</p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Label className="grid gap-1.5 text-xs text-muted-foreground">
            {i18n.t('settings.env.name')}
            <Input className="solid-field" value={name} onChange={(event) => setName(event.target.value)} />
          </Label>
          <Label className="grid gap-1.5 text-xs text-muted-foreground">
            {i18n.t('settings.env.remark')}
            <Input
              className="solid-field"
              value={remark}
              onChange={(event) => setRemark(event.target.value)}
              placeholder={i18n.t('settings.env.remark')}
            />
          </Label>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <Button type="button" size="sm" onClick={() => void window.browser.updateEnv({ env: env.id, name, remark })}>
            {i18n.t('settings.env.save')}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => void window.browser.openEnv(env.id)}>
            {env.windowOpen ? i18n.t('settings.env.show') : i18n.t('settings.env.open')}
          </Button>
          {!env.isDefault && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-auto text-destructive hover:text-destructive"
              onClick={() => setAsk(true)}
            >
              {i18n.t('settings.env.delete')}
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-2.5">
        <h2 className="text-sm font-semibold text-foreground">{i18n.t('settings.env.websites')}</h2>
        {env.sites.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-bp-surface py-10 text-center text-xs text-muted-foreground">
            {i18n.t('settings.env.noSitesDetail')}
          </div>
        ) : (
          <SurfaceCard>
            {env.sites.map((site) => (
              <div key={site.domain} className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="min-w-0 truncate font-mono text-[13px] font-medium text-foreground">{site.domain}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  <span className={site.cookiePresent ? 'text-bp-success' : ''}>
                    {site.cookiePresent ? i18n.t('settings.env.cookieOn') : i18n.t('settings.env.cookieOff')}
                  </span>
                  {' · '}
                  <span className="font-mono">{new Date(site.lastOpenedAt).toLocaleString()}</span>
                </span>
              </div>
            ))}
          </SurfaceCard>
        )}
      </div>

      <ConfirmDialog
        open={ask}
        title={i18n.t('settings.env.deleteTitle')}
        detail={i18n.t('settings.env.deleteDetail', { name: env.name })}
        onOpenChange={setAsk}
        onConfirm={() => {
          void window.browser.deleteEnv(env.id)
          onBack()
        }}
      />
    </div>
  )
}

function CreateEnvDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [name, setName] = useState(i18n.t('settings.env.newTitle'))
  const [remark, setRemark] = useState('')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{i18n.t('settings.env.newTitle')}</DialogTitle>
          <DialogDescription>{i18n.t('settings.env.newDetail')}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void window.browser.createEnv({ name, remark })
            setRemark('')
            onOpenChange(false)
          }}
        >
          <Label className="grid gap-1 text-xs text-muted-foreground">
            {i18n.t('settings.env.name')}
            <Input className="solid-field" value={name} onChange={(event) => setName(event.target.value)} />
          </Label>
          <Label className="grid gap-1 text-xs text-muted-foreground">
            {i18n.t('settings.env.remark')}
            <Input
              className="solid-field"
              value={remark}
              onChange={(event) => setRemark(event.target.value)}
              placeholder={i18n.t('settings.env.remark')}
            />
          </Label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {i18n.t('shell.common.cancel')}
            </Button>
            <Button type="submit">{i18n.t('settings.env.create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function methodBadgeClass(method: string): string {
  const m = method.toUpperCase()
  if (m === 'GET') return 'bg-bp-agent/12 text-bp-agent'
  if (m === 'POST') return 'bg-bp-success/12 text-bp-success'
  if (m === 'DELETE') return 'bg-destructive/12 text-destructive'
  if (m === 'PUT' || m === 'PATCH') return 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
  return 'bg-secondary text-muted-foreground'
}

function statusBadgeClass(status?: number): string {
  if (!status) return 'bg-secondary text-muted-foreground'
  if (status >= 200 && status < 300) return 'bg-bp-success/12 text-bp-success'
  if (status >= 300 && status < 400) return 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
  return 'bg-destructive/12 text-destructive'
}

function Captures({ state }: { state: UiState }) {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'ok' | 'err'>('all')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return state.captures.filter((item) => {
      if (q && !item.url.toLowerCase().includes(q) && !item.method.toLowerCase().includes(q)) return false
      if (statusFilter === 'ok') return Boolean(item.status && item.status >= 200 && item.status < 400)
      if (statusFilter === 'err') return Boolean(item.status && item.status >= 400)
      return true
    })
  }, [state.captures, query, statusFilter])

  return (
    <div className="mx-auto grid max-w-4xl gap-5 px-6 py-6">
      <PageHeader title={i18n.t('settings.net.title')} detail={i18n.t('settings.net.detail')} />

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={i18n.t('settings.net.search')}
            className="search-field h-9 pl-9"
          />
        </div>
        <SegmentedControl
          size="sm"
          surface="surface"
          value={statusFilter}
          onValueChange={setStatusFilter}
          options={[
            {
              value: 'all',
              label: (
                <span className="tabular-nums">
                  {i18n.t('marketPage.all')} ({state.captures.length})
                </span>
              )
            },
            {
              value: 'ok',
              activeClassName: 'text-bp-success font-mono',
              label: <span className="font-mono">2xx/3xx</span>
            },
            {
              value: 'err',
              activeClassName: 'text-destructive font-mono',
              label: <span className="font-mono">4xx/5xx</span>
            }
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-border bg-bp-surface py-16 text-center">
          <Radio className="size-6 text-muted-foreground/50" />
          <p className="text-xs text-muted-foreground">{i18n.t('settings.net.empty')}</p>
        </div>
      ) : (
        <SurfaceCard>
          {filtered.map((item) => (
            <div key={item.id} className="flex items-center gap-2.5 px-4 py-2.5 text-xs hover:bg-bp-surface-hover">
              <span className={cn('w-14 shrink-0 rounded-md px-1.5 py-0.5 text-center font-mono text-[10.5px] font-semibold', methodBadgeClass(item.method))}>
                {item.method}
              </span>
              <span className={cn('w-11 shrink-0 rounded-md px-1.5 py-0.5 text-center font-mono text-[10.5px] font-semibold', statusBadgeClass(item.status))}>
                {item.status ?? '…'}
              </span>
              {item.resourceType && (
                <span className="hidden shrink-0 rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
                  {item.resourceType}
                </span>
              )}
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground" title={item.url}>
                {item.url}
              </span>
            </div>
          ))}
        </SurfaceCard>
      )}
    </div>
  )
}

function permissionLabel(permission: string): string {
  if (permission === 'media') return i18n.t('settings.privacy.perm.media')
  if (permission === 'geolocation') return i18n.t('settings.privacy.perm.geolocation')
  if (permission === 'notifications') return i18n.t('settings.privacy.perm.notifications')
  if (permission === 'clipboard-read') return i18n.t('settings.privacy.perm.clipboard')
  if (permission === 'display-capture') return i18n.t('settings.privacy.perm.display')
  if (permission === 'midiSysex') return i18n.t('settings.privacy.perm.midi')
  if (permission === 'pointerLock') return i18n.t('settings.privacy.perm.pointerLock')
  if (permission === 'fullscreen') return i18n.t('settings.privacy.perm.fullscreen')
  if (permission === 'openExternal') return i18n.t('settings.privacy.perm.openExternal')
  return permission
}

function Privacy({ state }: { state: UiState }) {
  const [history, setHistory] = useState(true)
  const [cookies, setCookies] = useState(true)
  const [cache, setCache] = useState(true)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const clear = async (): Promise<void> => {
    setBusy(true)
    try {
      await window.browser.clearData({ history, cookies, cache })
      setConfirm(false)
      setMessage(i18n.t('settings.privacy.cleared'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-5 px-6 py-6">
      <PageHeader title={i18n.t('settings.privacy.title')} detail={i18n.t('settings.privacy.scope', { env: state.envName })} />

      <section className="rounded-2xl border border-border bg-bp-surface p-5">
        <h2 className="text-sm font-semibold text-foreground">{i18n.t('settings.privacy.clearTitle')}</h2>
        <div className="mt-3.5 grid gap-2.5 text-sm">
          <label className="flex items-center gap-2.5">
            <Checkbox checked={history} onCheckedChange={(value) => setHistory(value === true)} />
            {i18n.t('settings.privacy.history')}
          </label>
          <label className="flex items-center gap-2.5">
            <Checkbox checked={cookies} onCheckedChange={(value) => setCookies(value === true)} />
            {i18n.t('settings.privacy.cookies')}
          </label>
          <label className="flex items-center gap-2.5">
            <Checkbox checked={cache} onCheckedChange={(value) => setCache(value === true)} />
            {i18n.t('settings.privacy.cache')}
          </label>
        </div>
        {!confirm ? (
          <Button type="button" variant="outline" size="sm" className="mt-4" disabled={!history && !cookies && !cache} onClick={() => setConfirm(true)}>
            {i18n.t('settings.privacy.clearSelected')}
          </Button>
        ) : (
          <div className="mt-4 flex gap-2">
            <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void clear()}>
              <StatefulLabel
                active={busy ? 'busy' : 'idle'}
                items={[
                  { key: 'idle', content: i18n.t('settings.privacy.confirmClear') },
                  { key: 'busy', content: i18n.t('settings.privacy.clearing') }
                ]}
              />
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm(false)}>
              {i18n.t('shell.common.cancel')}
            </Button>
          </div>
        )}
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{i18n.t('settings.privacy.clearHint')}</p>
        {message && <p className="mt-2 text-xs font-medium text-bp-success">{message}</p>}
      </section>

      <section className="rounded-2xl border border-border bg-bp-surface p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">{i18n.t('settings.privacy.permissions')}</h2>
          {state.permissions.length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={() => void window.browser.clearPermissions()}>
              {i18n.t('settings.privacy.clearAll')}
            </Button>
          )}
        </div>
        {state.permissions.length === 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">{i18n.t('settings.privacy.none')}</p>
        ) : (
          <div className="mt-3 divide-y divide-border/60">
            {state.permissions.map((rule) => (
              <div key={rule.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-xs font-medium text-foreground">{rule.origin}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {permissionLabel(rule.permission)} ·{' '}
                    <span className={rule.decision === 'allow' ? 'text-bp-success' : 'text-destructive'}>
                      {rule.decision === 'allow' ? i18n.t('settings.privacy.allow') : i18n.t('settings.privacy.deny')}
                    </span>
                  </p>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => void window.browser.revokePermission(rule.id)}>
                  {i18n.t('settings.privacy.revoke')}
                </Button>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{i18n.t('settings.privacy.permissionHint')}</p>
      </section>
    </div>
  )
}

function Passwords({ state }: { state: UiState }) {
  const [items, setItems] = useState<PasswordEntry[]>([])
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const [vault, setVault] = useState<{ available: boolean; secure: boolean; backend?: string } | null>(null)
  useEffect(() => {
    let alive = true
    void window.browser.listPasswords().then((list) => {
      if (alive) setItems(list)
    })
    return () => {
      alive = false
    }
  }, [state.envId])

  useEffect(() => {
    let alive = true
    void window.browser
      .passwordStorageStatus()
      .then((status) => {
        if (alive) setVault(status)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [state.envId])

  const reload = async (): Promise<void> => {
    setRevealed({})
    setItems(await window.browser.listPasswords())
  }

  const toggleReveal = async (item: PasswordEntry): Promise<void> => {
    if (revealed[item.id]) {
      setRevealed((previous) => {
        const next = { ...previous }
        delete next[item.id]
        return next
      })
      return
    }
    const got = await window.browser.revealPassword(item.id)
    if (got) setRevealed((previous) => ({ ...previous, [item.id]: got.locked ? i18n.t('settings.passwords.revealFailed') : got.password }))
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-5 px-6 py-6">
      <PageHeader title={i18n.t('settings.passwords.title')} detail={i18n.t('settings.passwords.detail')} />

      <SurfaceCard>
        <Row
          title={i18n.t('settings.passwords.protect')}
          detail={
            !vault
              ? i18n.t('settings.passwords.checking')
              : vault.secure
                ? i18n.t('settings.passwords.secure') + (vault.backend ? ' (' + vault.backend + ')' : '')
                : i18n.t('settings.passwords.insecure')
          }
        >
          <span
            className={cn(
              'rounded-full px-2.5 py-0.5 text-xs font-medium',
              !vault
                ? 'bg-secondary text-muted-foreground'
                : vault.secure
                  ? 'bg-bp-success/12 text-bp-success'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
            )}
          >
            {!vault ? i18n.t('settings.passwords.checkingShort') : vault.secure ? i18n.t('settings.passwords.encrypted') : i18n.t('settings.passwords.plain')}
          </span>
        </Row>
        {vault && !vault.secure && (
          <p className="px-4 py-3 text-xs leading-relaxed text-amber-700 dark:text-amber-300">{i18n.t('settings.passwords.insecureDetail')}</p>
        )}
        <Row title={i18n.t('settings.passwords.autoSave')} detail={i18n.t('settings.passwords.autoSaveDetail')}>
          <Switch checked={state.settings.passwordSave} onCheckedChange={(passwordSave) => void window.browser.updateSettings({ passwordSave })} />
        </Row>
        <Row title={i18n.t('settings.passwords.autoFill')} detail={i18n.t('settings.passwords.autoFillDetail')}>
          <Switch
            checked={state.settings.passwordAutofill}
            onCheckedChange={(passwordAutofill) => void window.browser.updateSettings({ passwordAutofill })}
          />
        </Row>
      </SurfaceCard>

      <SurfaceCard>
        {items.length === 0 && <p className="px-4 py-8 text-center text-xs text-muted-foreground">{i18n.t('settings.passwords.empty')}</p>}
        {items.map((item) => (
          <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <div className="truncate font-mono text-[13px] font-medium text-foreground">{item.origin}</div>
              <div className="mt-0.5 truncate text-xs tabular-nums text-muted-foreground">
                {item.username || i18n.t('settings.passwords.noUsername')} ·{' '}
                {new Date(item.updatedAt).toLocaleString('zh-CN', { hour12: false })}
                {revealed[item.id] && (
                  <span className="ml-2 rounded-md bg-secondary px-1.5 py-0.5 font-mono text-foreground">{revealed[item.id]}</span>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => void toggleReveal(item)}>
                <StatefulLabel
                  active={revealed[item.id] ? 'hide' : 'show'}
                  items={[
                    { key: 'show', content: i18n.t('settings.passwords.show') },
                    { key: 'hide', content: i18n.t('settings.passwords.hide') }
                  ]}
                />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                title={i18n.t('settings.passwords.delete')}
                onClick={() => {
                  void window.browser.deletePassword(item.id).then(reload)
                }}
              >
                <X className="size-3.5" />
              </Button>
            </div>
          </div>
        ))}
      </SurfaceCard>

      {items.length > 0 && (
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void window.browser.clearPasswords().then(reload)
            }}
          >
            {i18n.t('settings.passwords.clear')}
          </Button>
        </div>
      )}
    </div>
  )
}

function General({ state }: { state: UiState }) {
  const { t } = useTranslation()
  const settings = state.settings
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [copiedEndpoint, setCopiedEndpoint] = useState(false)
  const currentTheme: ThemeSetting = settings.theme ?? 'auto'

  const copyPrompt = (): void => {
    void window.browser.copyConnectPrompt().then(() => {
      setCopiedPrompt(true)
      setTimeout(() => setCopiedPrompt(false), 2000)
    })
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-5 px-6 py-6">
      <PageHeader title={t('settings.general.title')} detail={t('settings.general.detail')} />

      <SurfaceCard>
        <Row title={t('settings.general.theme.title')} detail={t('settings.general.theme.detail')}>
          <SegmentedControl
            size="sm"
            value={currentTheme}
            onValueChange={(id) => void window.browser.updateSettings({ theme: id })}
            options={[
              {
                value: 'auto',
                activeClassName: 'text-bp-agent',
                label: (
                  <>
                    <Monitor className="size-3.5" />
                    {t('settings.general.theme.auto')}
                  </>
                )
              },
              {
                value: 'light',
                activeClassName: 'text-bp-agent',
                label: (
                  <>
                    <Sun className="size-3.5" />
                    {t('settings.general.theme.light')}
                  </>
                )
              },
              {
                value: 'dark',
                activeClassName: 'text-bp-agent',
                label: (
                  <>
                    <Moon className="size-3.5" />
                    {t('settings.general.theme.dark')}
                  </>
                )
              }
            ]}
          />
        </Row>

        <Row title={t('settings.general.language.title')} detail={t('settings.general.language.detail')}>
          <Select value={settings.language ?? 'auto'} onValueChange={(value) => void window.browser.updateSettings({ language: value as LanguageSetting })}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">{t('settings.general.language.auto')}</SelectItem>
              <SelectItem value="zh-CN">简体中文</SelectItem>{/* i18n-ignore 语言名用自身语言显示 */}
              <SelectItem value="en-US">English</SelectItem>
            </SelectContent>
          </Select>
        </Row>

        <Row title={i18n.t('settings.general.searchEngine')} detail={i18n.t('settings.general.searchEngineDetail')}>
          <Select value={settings.searchEngine} onValueChange={(value) => void window.browser.updateSettings({ searchEngine: value as SearchEngineId })}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {searchEngines.map((engine) => (
                <SelectItem key={engine.id} value={engine.id}>
                  <SearchEngineIcon id={engine.id} />
                  {i18n.t(`searchEngine.${engine.id}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>

        <Row title={i18n.t('settings.general.tabLayout')} detail={i18n.t('settings.general.tabLayoutDetail')}>
          <Select value={settings.tabLayout} onValueChange={(value) => void window.browser.updateSettings({ tabLayout: value as TabLayout })}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="top">{i18n.t('settings.general.top')}</SelectItem>
              <SelectItem value="left">{i18n.t('settings.general.left')}</SelectItem>
            </SelectContent>
          </Select>
        </Row>

        <Row title={i18n.t('settings.general.downloadDir')} detail={i18n.t('settings.general.downloadDirDetail')}>
          <div className="flex items-center gap-2">
            <MiddleTruncate
              text={settings.downloadDir || i18n.t('settings.general.systemDir')}
              tailChars={16}
              className="max-w-56 rounded-md bg-secondary px-2 py-1 font-mono text-[11px] text-muted-foreground"
            />
            <Button variant="outline" size="sm" onClick={() => void window.browser.pickDownloadDir()}>
              {i18n.t('settings.general.choose')}
            </Button>
            {settings.downloadDir && (
              <Button variant="ghost" size="sm" onClick={() => void window.browser.updateSettings({ downloadDir: '' })}>
                {i18n.t('settings.general.resetDefault')}
              </Button>
            )}
          </div>
        </Row>

        <Row title={i18n.t('settings.general.cacheCleanup')} detail={i18n.t('settings.general.cacheCleanupDetail')}>
          <Select
            value={settings.cacheCleanup}
            onValueChange={(value) => void window.browser.updateSettings({ cacheCleanup: value as 'off' | 'onClose' | 'weekly' })}
          >
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="off">{i18n.t('settings.general.cacheOff')}</SelectItem>
              <SelectItem value="onClose">{i18n.t('settings.general.cacheOnClose')}</SelectItem>
              <SelectItem value="weekly">{i18n.t('settings.general.cacheWeekly')}</SelectItem>
            </SelectContent>
          </Select>
        </Row>
      </SurfaceCard>

      <SurfaceCard>
        <Row title={i18n.t('settings.general.connect')} detail={i18n.t('settings.general.connectDetail')}>
          <Button variant={copiedPrompt ? 'secondary' : 'default'} size="sm" onClick={copyPrompt}>
            <StatefulLabel
              active={copiedPrompt ? 'copied' : 'idle'}
              items={[
                {
                  key: 'idle',
                  content: (
                    <>
                      <Bot className="size-3.5" />
                      {i18n.t('settings.general.copyPrompt')}
                    </>
                  )
                },
                {
                  key: 'copied',
                  content: (
                    <>
                      <Check className="size-3.5 text-bp-success" />
                      {i18n.t('settings.general.copiedPromptShort')}
                    </>
                  )
                }
              ]}
            />
          </Button>
        </Row>

        <Row title={i18n.t('settings.general.mcp')} detail={i18n.t('settings.general.mcpDetail')}>
          <div className="flex items-center gap-2.5">
            {settings.mcpEnabled && <span className="bp-pulse size-2 rounded-full bg-bp-success" />}
            <Switch checked={settings.mcpEnabled} onCheckedChange={(mcpEnabled) => void window.browser.updateSettings({ mcpEnabled })} />
          </div>
        </Row>

        <Row title={i18n.t('settings.general.toolMode')} detail={i18n.t('settings.general.toolModeDetail')}>
          <Select value={settings.toolMode} onValueChange={(value) => void window.browser.updateSettings({ toolMode: value as 'full' | 'search' })}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="search">{i18n.t('settings.general.search')}</SelectItem>
              <SelectItem value="full">{i18n.t('settings.general.full')}</SelectItem>
            </SelectContent>
          </Select>
        </Row>

        <div className="grid gap-3.5 p-4">
          <div className="grid grid-cols-[1fr_7rem] gap-2.5">
            <Field label={i18n.t('settings.general.field.address')}>
              <Input value="127.0.0.1" readOnly className="font-mono text-xs" />
            </Field>
            <Field label={i18n.t('settings.general.field.port')}>
              <NumberFieldInput
                value={settings.port}
                min={1024}
                max={65535}
                onCommit={(port) => void window.browser.updateSettings({ port })}
              />
            </Field>
          </div>
          <Field label={i18n.t('settings.general.field.endpoint')}>
            <div className="flex gap-2">
              <Input value={`http://127.0.0.1:${settings.port}/mcp`} readOnly className="font-mono text-xs" />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0"
                title={i18n.t('workflow.wb.copy')}
                onClick={() => {
                  void navigator.clipboard?.writeText(`http://127.0.0.1:${settings.port}/mcp`)
                  setCopiedEndpoint(true)
                  setTimeout(() => setCopiedEndpoint(false), 1600)
                }}
              >
                {copiedEndpoint ? <Check className="size-3.5 text-bp-success" /> : <Copy className="size-3.5" />}
              </Button>
            </div>
          </Field>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Field label={i18n.t('settings.general.field.concurrency')}>
              <NumberFieldInput
                value={settings.batchConcurrency}
                min={1}
                max={3}
                onCommit={(batchConcurrency) => void window.browser.updateSettings({ batchConcurrency })}
              />
            </Field>
            <Field label={i18n.t('settings.general.field.headlessLimit')}>
              <NumberFieldInput
                value={settings.headlessLimit}
                min={1}
                max={20}
                onCommit={(headlessLimit) => void window.browser.updateSettings({ headlessLimit })}
              />
            </Field>
            <Field label={i18n.t('settings.general.field.maxLiveTabs')}>
              <NumberFieldInput
                value={settings.maxLiveTabs}
                min={1}
                max={20}
                onCommit={(maxLiveTabs) => void window.browser.updateSettings({ maxLiveTabs })}
              />
            </Field>
            <Field label={i18n.t('settings.general.field.hibernateMinutes')}>
              <NumberFieldInput
                value={settings.tabHibernateMinutes}
                min={0}
                max={240}
                onCommit={(tabHibernateMinutes) => void window.browser.updateSettings({ tabHibernateMinutes })}
              />
            </Field>
            <Field label={i18n.t('settings.general.field.closeIdleMinutes')}>
              <NumberFieldInput
                value={settings.closeIdleMinutes}
                min={0}
                max={1440}
                onCommit={(closeIdleMinutes) => void window.browser.updateSettings({ closeIdleMinutes })}
              />
            </Field>
          </div>
        </div>
      </SurfaceCard>

      <StorageCard />
    </div>
  )
}

function NumberFieldInput({
  value,
  min,
  max,
  onCommit
}: {
  value: number
  min: number
  max?: number
  onCommit: (next: number) => void
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => {
    setDraft(String(value))
  }, [value])
  const commit = (): void => {
    const parsed = Math.round(Number(draft))
    if (!Number.isFinite(parsed)) {
      setDraft(String(value))
      return
    }
    const clamped = max !== undefined ? Math.min(max, Math.max(min, parsed)) : Math.max(min, parsed)
    setDraft(String(clamped))
    if (clamped !== value) onCommit(clamped)
  }
  return (
    <Input
      type="number"
      min={min}
      max={max}
      value={draft}
      className="font-mono text-xs"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Enter') {
          event.currentTarget.blur()
        }
      }}
    />
  )
}

function StorageCard() {
  const { t } = useTranslation()
  const [usage, setUsage] = useState<Record<string, number> | null>(null)
  const [cleaning, setCleaning] = useState(false)
  const [notice, setNotice] = useState('')
  const refresh = async (): Promise<void> => {
    setUsage(await window.browser.dataUsage())
  }
  useEffect(() => {
    void refresh()
  }, [])
  const size = (value?: number): string => {
    if (!value) return '0 MB'
    if (value >= 1024 * 1024 * 1024) return `${(value / 1024 ** 3).toFixed(1)} GB`
    return `${Math.round(value / 1024 / 1024)} MB`
  }

  const tiles = [
    { key: 'screenshots', label: t('settings.general.storage.screenshots'), val: usage?.screenshots },
    { key: 'runs', label: t('settings.general.storage.runs'), val: usage?.runs },
    { key: 'media', label: t('settings.general.storage.media'), val: usage?.media },
    { key: 'partitions', label: t('settings.general.storage.partitions'), val: usage?.partitions },
    { key: 'cache', label: t('settings.general.storage.cache'), val: usage?.cache }
  ]

  return (
    <SurfaceCard>
      <div className="grid gap-3.5 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-foreground">{t('settings.general.storage.title')}</div>
            <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{t('settings.general.storage.detail')}</div>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={cleaning}
            onClick={async () => {
              setCleaning(true)
              try {
                const result = await window.browser.pruneData()
                await refresh()
                setNotice(
                  result.files
                    ? t('settings.general.storage.freed', { files: result.files, mb: Math.max(1, Math.round(result.bytes / 1024 / 1024)) })
                    : t('settings.general.storage.nothing')
                )
              } finally {
                setCleaning(false)
              }
            }}
          >
            <StatefulLabel
              active={cleaning ? 'busy' : 'idle'}
              items={[
                { key: 'idle', content: t('settings.general.storage.clean') },
                { key: 'busy', content: t('settings.general.storage.cleaning') }
              ]}
            />
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-5">
          {tiles.map((tile) => (
            <div key={tile.key} className="rounded-xl border border-border/80 bg-bp-canvas px-3 py-2.5">
              <div className="truncate text-[11px] text-muted-foreground">{tile.label}</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-foreground">{size(tile.val)}</div>
            </div>
          ))}
        </div>
        {notice && <div className="text-xs font-medium text-bp-success">{notice}</div>}
      </div>
    </SurfaceCard>
  )
}

function About({ state }: { state: UiState }) {
  return (
    <div className="mx-auto grid max-w-3xl gap-5 px-6 py-6">
      <div className="flex items-center gap-4 rounded-2xl border border-border bg-bp-surface p-5">
        <svg viewBox="0 0 64 64" className="size-12 shrink-0" aria-hidden="true">
          <rect width="64" height="64" rx="16" fill="#1e293b" />
          <circle cx="32" cy="32" r="14" fill="none" stroke="#e2e8f0" strokeWidth="2.4" />
          <ellipse cx="32" cy="32" rx="6.4" ry="14" fill="none" stroke="#e2e8f0" strokeWidth="2.2" />
          <path d="M18 32h28" fill="none" stroke="#3b82f6" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
        <div>
          <h1 className="text-base font-semibold text-foreground">{i18n.t('settings.about.title')}</h1>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{i18n.t('settings.about.tagline')}</p>
        </div>
      </div>

      <SurfaceCard>
        <Row title={i18n.t('settings.about.version')} detail={i18n.t('settings.about.versionDetail')}>
          <span className="rounded-md bg-secondary px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-foreground">
            {state.version ? `v${state.version}` : '…'}
          </span>
        </Row>
      </SurfaceCard>
    </div>
  )
}

function Row({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-foreground">{title}</div>
        <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{detail}</div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Label className="grid gap-1.5 text-xs text-muted-foreground">
      {label}
      {children}
    </Label>
  )
}

function EnvMark({ children, color, large }: { children: ReactNode; color: string; large?: boolean }) {
  return (
    <span
      className={cn('grid shrink-0 place-items-center rounded-xl font-semibold', large ? 'size-11 text-base' : 'size-9 text-sm')}
      style={{ backgroundColor: `${color}1c`, color }}
    >
      {children}
    </span>
  )
}

function ConfirmDialog({
  open,
  title,
  detail,
  onOpenChange,
  onConfirm
}: {
  open: boolean
  title: string
  detail: string
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{detail}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {i18n.t('shell.common.cancel')}
          </Button>
          <Button type="button" variant="destructive" onClick={onConfirm}>
            {i18n.t('settings.env.delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
