import { useState } from 'react'
import { Activity, Bot, CheckCircle2, Play, XCircle } from 'lucide-react'
import type { UiState, WorkflowParam } from '../../shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import i18n from './i18n'

type RunResult = { ok?: boolean; error?: string; outputs?: Record<string, unknown> }
type Field =
  | { kind: 'time-range'; start: WorkflowParam; end: WorkflowParam }
  | { kind: 'single'; param: WorkflowParam }

export function WorkflowUse({ workflow }: { workflow: UiState['workflows'][number] }) {
  const [inputs, setInputs] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [lastResult, setLastResult] = useState<RunResult | null>(null)
  const fields = groupParams(workflow.params)
  const setValue = (name: string, value: string): void => {
    setInputs((current) => ({ ...current, [name]: value }))
  }

  return (
    <form
      className="grid gap-4 rounded-2xl border border-border bg-bp-surface p-4"
      onSubmit={(event) => {
        event.preventDefault()
        setBusy(true)
        setNotice('')
        setLastResult(null)
        void window.browser
          .runWorkflow({ workflow: workflow.id, inputs })
          .then((result) => {
            setLastResult(result)
            setNotice(summarize(result))
          })
          .catch((reason: unknown) => {
            const err = reason instanceof Error ? reason.message : i18n.t('market.runFailed')
            setLastResult({ ok: false, error: err })
            setNotice(err)
          })
          .finally(() => setBusy(false))
      }}
    >
      {fields.length === 0 && <p className="text-xs text-muted-foreground">{i18n.t('market.noParams')}</p>}
      {fields.map((field) =>
        field.kind === 'time-range' ? (
          <div key={`${field.start.name}-${field.end.name}`} className="grid gap-2.5 sm:grid-cols-2">
            <TimeField
              label={field.start.description || field.start.name}
              value={inputs[field.start.name] ?? ''}
              onChange={(value) => setValue(field.start.name, value)}
            />
            <TimeField
              label={field.end.description || field.end.name}
              value={inputs[field.end.name] ?? ''}
              onChange={(value) => setValue(field.end.name, value)}
            />
          </div>
        ) : (
          <ParamField
            key={field.param.name}
            param={field.param}
            value={inputs[field.param.name] ?? ''}
            onChange={(value) => setValue(field.param.name, value)}
          />
        )
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="submit" size="sm" className="gap-1.5" disabled={busy}>
          <Play className="size-3.5 fill-current" />
          {busy ? i18n.t('market.running') : i18n.t('market.run')}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => {
            void window.browser
              .copyAgentPrompt(workflow.id)
              .then(() => {
                setLastResult(null)
                setNotice(i18n.t('market.copiedPrompt'))
              })
              .catch((reason: unknown) => {
                setNotice(reason instanceof Error ? reason.message : i18n.t('market.copyFailed'))
              })
          }}
        >
          <Bot className="size-3.5" />
          {i18n.t('market.giveToAgent')}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => void window.browser.openWorkflowRuns(workflow.id)}
        >
          <Activity className="size-3.5" />
          {i18n.t('market.runs')}
        </Button>
      </div>

      {lastResult ? (
        <div
          className={`grid gap-2 rounded-xl border p-3 text-xs ${
            lastResult.ok === false
              ? 'border-destructive/30 bg-destructive/10 text-destructive'
              : 'border-bp-success/30 bg-bp-success/10 text-foreground'
          }`}
        >
          <div className="flex items-center gap-1.5 font-medium">
            {lastResult.ok === false ? (
              <XCircle className="size-4 shrink-0 text-destructive" />
            ) : (
              <CheckCircle2 className="size-4 shrink-0 text-bp-success" />
            )}
            <span>{lastResult.ok === false ? lastResult.error || i18n.t('market.runFailed') : i18n.t('market.runDone')}</span>
          </div>
          {lastResult.outputs && Object.keys(lastResult.outputs).length > 0 && (
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-border/70 bg-bp-surface p-2.5 font-mono text-[11px] text-foreground">
              {JSON.stringify(lastResult.outputs, null, 2)}
            </pre>
          )}
        </div>
      ) : (
        notice && <p className="text-xs text-muted-foreground">{notice}</p>
      )}
    </form>
  )
}

function ParamField({ param, value, onChange }: { param: WorkflowParam; value: string; onChange: (value: string) => void }) {
  const label = param.description || param.name
  if (param.type === 'number') {
    return (
      <Label className="grid gap-1.5 text-xs text-muted-foreground">
        {label}
        <Input type="number" className="solid-field" value={value} onChange={(event) => onChange(event.target.value)} />
      </Label>
    )
  }
  if (param.type === 'time') return <TimeField label={label} value={value} onChange={onChange} />
  if (param.type === 'time-range') return <TimeRangeField label={label} value={value} onChange={onChange} />
  if (param.type === 'select' && param.options.length) {
    return (
      <fieldset className="grid gap-1.5">
        <legend className="text-xs text-muted-foreground">{label}</legend>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {param.options.map((option) => {
            const active = value === option
            return (
              <button
                key={option}
                type="button"
                onClick={() => onChange(option)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'border-bp-agent bg-bp-agent/12 text-bp-agent'
                    : 'border-border bg-bp-canvas text-foreground hover:bg-bp-surface-hover'
                }`}
              >
                {option}
              </button>
            )
          })}
        </div>
      </fieldset>
    )
  }
  if (param.type === 'checkbox' && param.options.length) {
    const picked = new Set(
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    )
    return (
      <fieldset className="grid gap-1.5">
        <legend className="text-xs text-muted-foreground">{label}</legend>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {param.options.map((option) => {
            const active = picked.has(option)
            return (
              <button
                key={option}
                type="button"
                onClick={() => {
                  const next = new Set(picked)
                  if (active) next.delete(option)
                  else next.add(option)
                  onChange(param.options.filter((item) => next.has(item)).join(','))
                }}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'border-bp-agent bg-bp-agent/12 text-bp-agent'
                    : 'border-border bg-bp-canvas text-foreground hover:bg-bp-surface-hover'
                }`}
              >
                {option}
              </button>
            )
          })}
        </div>
      </fieldset>
    )
  }
  return (
    <Label className="grid gap-1.5 text-xs text-muted-foreground">
      {label}
      <Input className="solid-field" value={value} onChange={(event) => onChange(event.target.value)} />
    </Label>
  )
}

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <Label className="grid gap-1.5 text-xs text-muted-foreground">
      {label}
      <Input type="datetime-local" className="solid-field" value={toPicker(value)} onChange={(event) => onChange(fromPicker(event.target.value))} />
    </Label>
  )
}

function TimeRangeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [start, end] = splitRange(value)
  return (
    <fieldset className="grid gap-1.5">
      <legend className="text-xs text-muted-foreground">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
        <Input
          type="datetime-local"
          className="solid-field"
          aria-label={i18n.t('market.timeFrom')}
          value={toPicker(start)}
          onChange={(event) => onChange(joinRange(fromPicker(event.target.value), end))}
        />
        <span className="text-center text-xs text-muted-foreground">{i18n.t('market.timeSeparator')}</span>
        <Input
          type="datetime-local"
          className="solid-field"
          aria-label={i18n.t('market.timeTo')}
          value={toPicker(end)}
          onChange={(event) => onChange(joinRange(start, fromPicker(event.target.value)))}
        />
      </div>
    </fieldset>
  )
}

function groupParams(params: WorkflowParam[]): Field[] {
  const fields: Field[] = []
  for (let index = 0; index < params.length; index += 1) {
    const current = params[index]
    const next = params[index + 1]
    if (current.type === 'time' && next?.type === 'time' && isBound(current, 'start') && isBound(next, 'end')) {
      fields.push({ kind: 'time-range', start: current, end: next })
      index += 1
      continue
    }
    fields.push({ kind: 'single', param: current })
  }
  return fields
}

function isBound(param: WorkflowParam, kind: 'start' | 'end'): boolean {
  const name = param.name.trim()
  const label = param.description?.trim() || ''
  if (kind === 'start') return /^(开始|start)/i.test(name) || /^(开始|start)/i.test(label) // i18n-ignore 节点标题启发式
  return /^(结束|end)/i.test(name) || /^(结束|end)/i.test(label) // i18n-ignore 节点标题启发式
}

function toPicker(value: string): string {
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/)
  if (!match) return ''
  return `${match[1]}T${match[2] || '00:00'}`
}

function fromPicker(value: string): string {
  const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/)
  return match ? `${match[1]} ${match[2]}` : ''
}

function splitRange(value: string): [string, string] {
  const [start, end] = value.split(/\s*~\s*/)
  return [start?.trim() || '', end?.trim() || '']
}

function joinRange(start: string, end: string): string {
  if (!start && !end) return ''
  return `${start} ~ ${end}`
}

function summarize(result: RunResult): string {
  if (result.ok === false) return result.error || i18n.t('market.runFailed')
  const outputs = result.outputs ?? {}
  const text = Object.entries(outputs)
    .map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
    .join('；')
  return text ? text.slice(0, 240) : i18n.t('market.runDone')
}
