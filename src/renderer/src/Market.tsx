import { useEffect, useMemo, useState } from 'react'
import { Activity, Bot, Check, ExternalLink, Globe, Layers, Play, Sparkles, Square } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TabInfo, UiState, WorkflowParam, WorkflowRunResult, WorkflowRunTarget } from '../../shared/types'
import { formatMatchSummary, isHttpWebUrl, urlMatchesAny } from '../../shared/workflow-match'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { StatefulLabel } from '@/components/ui/stateful-label'
import { ResultWorkbench } from './components/ResultWorkbench'
import i18n from './i18n'

type Field =
  | { kind: 'time-range'; start: WorkflowParam; end: WorkflowParam }
  | { kind: 'single'; param: WorkflowParam }

function cleanExplain(reason: unknown, fallback: string): string {
  const raw = reason instanceof Error ? reason.message : fallback
  return raw.replace(/^Error invoking remote method '[^']+': Error: /, '') || fallback
}

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

export function WorkflowUse({
  workflow,
  state,
  fixedTab,
  fixedTaskId,
  compact = false
}: {
  workflow: UiState['workflows'][number]
  state?: UiState | null
  fixedTab?: TabInfo
  fixedTaskId?: string
  compact?: boolean
}) {
  const { t } = useTranslation()
  const tasks = useMemo(
    () =>
      workflow.tasks && workflow.tasks.length > 0
        ? workflow.tasks
        : [
            {
              id: 'default',
              name: workflow.name,
              description: workflow.remark,
              params: workflow.params,
              matches: workflow.matches,
              declaredMatches: workflow.declaredMatches ?? [],
              targetMode: workflow.targetMode,
              declaredTargetMode: workflow.declaredTargetMode ?? 'auto',
              site: workflow.site
            }
          ],
    [workflow]
  )
  const [selectedTaskId, setSelectedTaskId] = useState<string>(
    () => fixedTaskId || workflow.defaultTask || tasks[0]?.id || 'default'
  )
  const activeTask = useMemo(
    () => tasks.find((item) => item.id === (fixedTaskId || selectedTaskId)) ?? tasks[0],
    [tasks, fixedTaskId, selectedTaskId]
  )

  useEffect(() => {
    setSelectedTaskId(fixedTaskId || workflow.defaultTask || tasks[0]?.id || 'default')
  }, [workflow.id, workflow.defaultTask, fixedTaskId, tasks])

  const [inputs, setInputs] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    for (const p of activeTask.params) {
      if (p.defaultValue !== undefined) init[p.name] = p.defaultValue
    }
    return init
  })
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [copiedAgent, setCopiedAgent] = useState(false)
  const [lastResult, setLastResult] = useState<WorkflowRunResult | null>(null)

  useEffect(() => {
    const init: Record<string, string> = {}
    for (const p of activeTask.params) {
      if (p.defaultValue !== undefined) init[p.name] = p.defaultValue
    }
    setInputs(init)
    setLastResult(null)
    setNotice('')
  }, [workflow.id, activeTask.id, activeTask.params])

  const webTabs = useMemo(() => {
    const list = (state?.tabs ?? []).filter((tab) => tab.kind === 'page' && isHttpWebUrl(tab.url))
    return [...list].sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1
      if (Boolean(a.hibernated) !== Boolean(b.hibernated)) return a.hibernated ? 1 : -1
      return (b.lastActiveAt ?? 0) - (a.lastActiveAt ?? 0)
    })
  }, [state?.tabs])

  const matchingTabs = useMemo(() => {
    if (!activeTask.matches.length) return webTabs
    return webTabs.filter((tab) => urlMatchesAny(tab.url, activeTask.matches))
  }, [webTabs, activeTask.matches])

  const [targetChoice, setTargetChoice] = useState<'tab' | 'url'>(() =>
    activeTask.targetMode === 'active-page' && matchingTabs.length === 0 ? 'url' : 'tab'
  )
  const [selectedTabId, setSelectedTabId] = useState<string>(() => fixedTab?.id || matchingTabs[0]?.id || '')
  const [targetUrl, setTargetUrl] = useState('')
  const [stayInView, setStayInView] = useState(() => !fixedTab)

  useEffect(() => {
    if (fixedTab) {
      setSelectedTabId(fixedTab.id)
      setTargetChoice('tab')
      return
    }
    if (activeTask.targetMode !== 'active-page') return
    if (matchingTabs.length > 0) {
      if (!matchingTabs.some((item) => item.id === selectedTabId)) {
        setSelectedTabId(matchingTabs[0].id)
      }
      setTargetChoice('tab')
    } else {
      setSelectedTabId('')
      setTargetChoice('url')
    }
  }, [fixedTab, workflow.id, activeTask.id, activeTask.targetMode, matchingTabs, selectedTabId])

  const activeRun = state?.activeRuns?.find((r) => r.workflowId === workflow.id && (!r.taskId || r.taskId === activeTask.id))
  const isRunning = busy || Boolean(activeRun)
  const fields = groupParams(activeTask.params)
  const matchSummary = formatMatchSummary(activeTask.matches)

  const setValue = (name: string, value: string): void => {
    setInputs((current) => ({ ...current, [name]: value }))
  }

  const buildTarget = (): WorkflowRunTarget => {
    if (activeTask.targetMode === 'pure') {
      return { mode: 'pure', background: true }
    }
    if (activeTask.targetMode === 'new-tab') {
      return { mode: 'new-tab', background: stayInView }
    }
    if (fixedTab) {
      return { mode: 'tab', currentTab: Boolean(fixedTab.active), tabId: fixedTab.id, background: false }
    }
    if (targetChoice === 'url') {
      return { mode: 'url', url: targetUrl.trim(), background: stayInView }
    }
    return { mode: 'tab', tabId: selectedTabId || undefined, background: stayInView }
  }

  const canSubmit =
    activeTask.targetMode !== 'active-page' ||
    Boolean(fixedTab) ||
    (targetChoice === 'tab' ? Boolean(selectedTabId) : Boolean(targetUrl.trim()))

  return (
    <form
      className={compact ? 'grid gap-2.5' : 'grid gap-3.5 rounded-2xl border border-border bg-bp-surface p-4'}
      onSubmit={(event) => {
        event.preventDefault()
        if (!canSubmit || isRunning) return
        setBusy(true)
        setNotice('')
        setLastResult(null)
        void window.browser
          .runWorkflow({ workflow: workflow.id, task: activeTask.id, inputs, target: buildTarget() })
          .then((result) => {
            setLastResult(result)
          })
          .catch((reason: unknown) => {
            const err = cleanExplain(reason, i18n.t('market.runFailed'))
            setLastResult({ ok: false, error: err })
          })
          .finally(() => setBusy(false))
      }}
    >
      {tasks.length > 1 && !fixedTaskId && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-foreground">{i18n.t('market.selectTask')}</span>
            <span className="font-mono text-[10.5px] text-muted-foreground">{activeTask.id}</span>
          </div>
          {tasks.length <= 4 ? (
            <SegmentedControl
              size="xs"
              surface={compact ? 'surface' : 'canvas'}
              value={activeTask.id}
              onValueChange={setSelectedTaskId}
              options={tasks.map((task) => ({
                value: task.id,
                activeClassName: 'text-bp-agent',
                label: task.name
              }))}
            />
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {tasks.map((task) => {
                const picked = task.id === activeTask.id
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => setSelectedTaskId(task.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      picked
                        ? 'border-bp-agent bg-bp-agent/12 text-bp-agent'
                        : 'border-border/80 bg-bp-canvas text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {task.name}
                  </button>
                )
              })}
            </div>
          )}
          {activeTask.description && (
            <p className="text-xs leading-relaxed text-muted-foreground">{activeTask.description}</p>
          )}
        </div>
      )}

      {/* 目标网页与 Chrome 插件式匹配范围区 */}
      <div
        className={
          compact
            ? 'grid gap-2 rounded-lg border border-border/75 bg-bp-surface p-2.5 text-xs'
            : 'grid gap-2 rounded-xl border border-border/80 bg-bp-canvas/80 p-3 text-xs'
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-medium text-foreground">
            {activeTask.targetMode === 'pure' ? (
              <Sparkles className="size-3.5 text-bp-agent" />
            ) : activeTask.targetMode === 'new-tab' ? (
              <ExternalLink className="size-3.5 text-bp-agent" />
            ) : (
              <Layers className="size-3.5 text-bp-agent" />
            )}
            <span>
              {activeTask.targetMode === 'pure'
                ? t('workflow.target.pureTitle')
                : activeTask.targetMode === 'new-tab'
                  ? t('workflow.target.newTabTitle')
                  : t('workflow.target.activePageTitle')}
            </span>
          </div>

          {matchSummary && (
            <span className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-bp-surface px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground">
              <Globe className="size-3 text-bp-agent" />
              {matchSummary === '<all_urls>' ? t('workflow.target.allUrls') : matchSummary}
            </span>
          )}
        </div>

        {activeTask.targetMode === 'active-page' && !fixedTab && (
          <div className="grid gap-2 pt-0.5">
            <SegmentedControl
              size="xs"
              surface={compact ? 'canvas' : 'surface'}
              className="w-fit"
              value={targetChoice}
              onValueChange={setTargetChoice}
              options={[
                {
                  value: 'tab',
                  activeClassName: 'text-bp-agent',
                  label: (
                    <span className="tabular-nums">
                      {t('workflow.target.pickOpenTab')} ({matchingTabs.length})
                    </span>
                  )
                },
                {
                  value: 'url',
                  activeClassName: 'text-bp-agent',
                  label: t('workflow.target.enterUrl')
                }
              ]}
            />

            {targetChoice === 'tab' ? (
              matchingTabs.length > 0 ? (
                <div className="bp-scroll-contain grid max-h-36 gap-1 overflow-y-auto">
                  {matchingTabs.map((tab) => {
                    const picked = tab.id === selectedTabId
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSelectedTabId(tab.id)}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                          picked
                            ? 'border-bp-agent bg-bp-agent/10 text-foreground'
                            : 'border-border/70 bg-bp-surface text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground'
                        }`}
                      >
                        {tab.favicon ? (
                          <img src={tab.favicon} alt="" className="size-3.5 shrink-0 rounded-[3px] object-cover" />
                        ) : (
                          <Globe className="size-3.5 shrink-0 text-muted-foreground" />
                        )}
                        <span className="min-w-0 flex-1 truncate text-xs font-medium">{tab.title || tab.url}</span>
                        <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">{hostLabel(tab.url)}</span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                  {t('workflow.target.noMatchTabHint', {
                    pattern: matchSummary === '<all_urls>' ? t('workflow.target.allUrls') : matchSummary || '<all_urls>'
                  })}
                </p>
              )
            ) : (
              <Input
                value={targetUrl}
                onChange={(event) => setTargetUrl(event.target.value)}
                placeholder={
                  activeTask.site
                    ? `${activeTask.site}/...`
                    : t('workflow.target.urlPlaceholder')
                }
                className="solid-field h-8 font-mono text-xs"
              />
            )}
          </div>
        )}

        {activeTask.targetMode === 'active-page' && fixedTab && (
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span>{t('workflow.target.currentTab')}：</span>
            <span className="min-w-0 flex-1 truncate font-medium text-foreground">{fixedTab.title || fixedTab.url}</span>
          </div>
        )}

        {activeTask.targetMode !== 'pure' && !fixedTab && (
          <label className="inline-flex cursor-pointer items-center gap-2 pt-0.5 text-[11px] text-muted-foreground select-none">
            <Checkbox
              checked={stayInView}
              onCheckedChange={(checked) => setStayInView(checked === true)}
              className="size-3.5"
            />
            <span>{t('workflow.target.stayInView')}</span>
          </label>
        )}
      </div>

      {fields.length === 0 && !compact && <p className="text-xs text-muted-foreground">{i18n.t('market.noParams')}</p>}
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

      {activeRun && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-bp-agent/30 bg-bp-agent/10 px-3 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="bp-pulse size-2 shrink-0 rounded-full bg-bp-agent" />
            <span className="truncate font-medium text-foreground">
              {t('workflow.run.progress', {
                step: activeRun.stepIndex,
                total: activeRun.totalSteps,
                node: activeRun.nodeTitle
              })}
            </span>
          </div>
          <Button
            type="button"
            variant="destructive"
            size="xs"
            className="shrink-0 gap-1"
            onClick={() => void window.browser.cancelWorkflow({ runId: activeRun.runId, workflowId: workflow.id })}
          >
            <Square className="size-2.5 fill-current" />
            {t('workflow.run.stop')}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {isRunning ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="gap-1.5"
            onClick={() => void window.browser.cancelWorkflow({ runId: activeRun?.runId, workflowId: workflow.id })}
          >
            <Square className="size-3 fill-current" />
            {t('workflow.run.stop')}
          </Button>
        ) : (
          <Button type="submit" size="sm" className="gap-1.5" disabled={!canSubmit}>
            <Play className="size-3.5 fill-current" />
            {i18n.t('market.run')}
          </Button>
        )}

        {!compact && (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                void window.browser
                  .copyAgentPrompt({ id: workflow.id, task: tasks.length > 1 ? activeTask.id : undefined })
                  .then(() => {
                    setNotice('')
                    setCopiedAgent(true)
                    window.setTimeout(() => setCopiedAgent(false), 1800)
                  })
                  .catch((reason: unknown) => {
                    setNotice(reason instanceof Error ? reason.message : i18n.t('market.copyFailed'))
                  })
              }}
            >
              <StatefulLabel
                active={copiedAgent ? 'copied' : 'idle'}
                items={[
                  {
                    key: 'idle',
                    content: (
                      <>
                        <Bot className="size-3.5" />
                        {i18n.t('market.giveToAgent')}
                      </>
                    )
                  },
                  {
                    key: 'copied',
                    content: (
                      <>
                        <Check className="size-3.5 text-bp-success" />
                        {i18n.t('workflow.wb.copied')}
                      </>
                    )
                  }
                ]}
              />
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
          </>
        )}
      </div>

      {lastResult ? (
        <div className={compact ? 'border-t border-border/70 pt-2.5' : undefined}>
          <ResultWorkbench result={lastResult} compact={compact} />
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
