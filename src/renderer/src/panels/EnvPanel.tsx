import { useState, type FormEvent } from 'react'
import { Check, ExternalLink, Plus } from 'lucide-react'
import type { UiState } from '../../../shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatefulLabel } from '@/components/ui/stateful-label'
import { popoverPosition } from './position'
import { envAccentColor } from '../theme'
import i18n from '../i18n'

export function EnvPanel({ x, y, envId, state, close }: { x: number; y: number; envId: string; state: UiState; close: () => void }) {
  const env = state.envs.find((item) => item.id === envId)
  const [name, setName] = useState(env?.name ?? '')
  const [remark, setRemark] = useState(env?.remark ?? '')
  const [saving, setSaving] = useState(false)
  const width = 336
  const align = x > window.innerWidth / 2 ? 'end' : 'start'
  const { left, top } = popoverPosition(x, y, width, 8, 380, align)

  if (!env) {
    return (
      <div
        className="bp-popup-shadow absolute z-20 rounded-2xl border border-border bg-bp-elevated p-4 text-sm text-foreground"
        style={{ left, top, width }}
      >
        {i18n.t('env.missing')}
      </div>
    )
  }

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const next = name.trim()
    if (!next) return
    setSaving(true)
    try {
      await window.browser.updateEnv({ env: envId, name: next, remark: remark.trim() })
      close()
    } finally {
      setSaving(false)
    }
  }

  const accent = envAccentColor(envId)
  const otherEnvs = state.envs.filter((item) => item.id !== envId).slice(0, 6)

  return (
    <div
      data-origin={align === 'end' ? 'top-end' : 'top-start'}
      className="bp-popup-shadow bp-pop-in absolute z-20 overflow-hidden rounded-2xl border border-border bg-bp-elevated text-foreground"
      style={{ left, top, width }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <form className="grid gap-3 p-3.5" onSubmit={(event) => void save(event)}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
            <span className="text-sm font-semibold">{i18n.t('env.edit')}</span>
          </div>
          <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{envId}</span>
        </div>
        <label className="grid gap-1 text-xs text-muted-foreground">
          {i18n.t('env.name')}
          <Input value={name} onChange={(event) => setName(event.target.value)} className="h-8 text-xs" autoFocus />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          {i18n.t('env.remark')}
          <Input
            value={remark}
            onChange={(event) => setRemark(event.target.value)}
            placeholder={i18n.t('env.remarkPlaceholder')}
            className="h-8 text-xs"
          />
        </label>
        <div className="flex justify-end gap-2 pt-0.5">
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={close}>
            {i18n.t('shell.common.cancel')}
          </Button>
          <Button type="submit" size="sm" className="h-7 text-xs" disabled={!name.trim() || saving}>
            <StatefulLabel
              active={saving ? 'saving' : 'idle'}
              items={[
                { key: 'idle', content: i18n.t('env.save') },
                { key: 'saving', content: i18n.t('env.saving') }
              ]}
            />
          </Button>
        </div>
      </form>

      <div className="border-t border-border/80 bg-bp-canvas/60 px-2.5 py-2">
        <div className="flex items-center justify-between px-1 pb-1.5">
          <span className="text-[11px] font-medium text-muted-foreground">{i18n.t('settings.sections.env')}</span>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-bp-agent hover:bg-bp-agent/10"
            onClick={() => {
              void window.browser.createEnv({ name: i18n.t('menu.newEnv') })
              close()
            }}
          >
            <Plus className="size-3" />
            {i18n.t('menu.newEnv')}
          </button>
        </div>
        <div className="bp-scroll-contain grid max-h-36 gap-0.5 overflow-y-auto">
          <div className="flex items-center gap-2 rounded-lg bg-bp-surface px-2 py-1.5 text-xs font-medium">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
            <span className="min-w-0 flex-1 truncate">{env.name}</span>
            <Check className="size-3.5 shrink-0 text-bp-agent" />
          </div>
          {otherEnvs.map((item) => (
            <button
              key={item.id}
              type="button"
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-bp-surface hover:text-foreground"
              onClick={() => {
                void window.browser.openEnv(item.id)
                close()
              }}
            >
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: envAccentColor(item.id) }} />
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              <ExternalLink className="size-3 shrink-0 opacity-60" />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
