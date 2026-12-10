import { useMemo, useState } from 'react'
import { Activity, ChevronDown, ExternalLink, Globe, Play, Square, Workflow, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PluginTaskInfo, UiState, WorkflowRunResult } from '../../../shared/types'
import { formatMatchSummary, isHttpWebUrl, urlMatchesAny } from '../../../shared/workflow-match'
import { Button } from '@/components/ui/button'
import { WorkflowMark } from '../WorkflowMark'
import { WorkflowUse } from '../Market'
import { ResultWorkbench } from '../components/ResultWorkbench'
import { popoverPosition } from './position'

function hostOf(url?: string): string {
  if (!url) return ''
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

type QuickTaskEntry = {
  key: string
  wf: UiState['workflows'][number]
  task: PluginTaskInfo
  multi: boolean
}

export function WorkflowQuickPanel({
  x,
  y,
  initialId,
  state,
  close
}: {
  x: number
  y: number
  initialId?: string
  state: UiState
  close: () => void
}) {
  const { t } = useTranslation()
  const width = 408
  const { left, top } = popoverPosition(x, y, width, 8, 460, 'end')
  const activeTab = state.tabs.find((tab) => tab.active && tab.kind === 'page' && isHttpWebUrl(tab.url))
  const currentUrl = activeTab?.url || ''
  const currentHost = hostOf(currentUrl)

  const [expandedKey, setExpandedKey] = useState<string>(initialId || '')
  const [showOthers, setShowOthers] = useState(false)
  const [runningKey, setRunningKey] = useState('')
  const [quickResults, setQuickResults] = useState<Record<string, WorkflowRunResult>>({})

  const { matched, others } = useMemo(() => {
    const hit: QuickTaskEntry[] = []
    const rest: QuickTaskEntry[] = []
    for (const wf of state.workflows) {
      const tasks: PluginTaskInfo[] =
        wf.tasks && wf.tasks.length > 0
          ? wf.tasks
          : [
              {
                id: 'default',
                name: wf.name,
                description: wf.remark,
                params: wf.params,
                matches: wf.matches,
                declaredMatches: wf.declaredMatches ?? [],
                targetMode: wf.targetMode,
                declaredTargetMode: wf.declaredTargetMode ?? 'auto',
                site: wf.site
              }
            ]
      const multi = tasks.length > 1
      for (const task of tasks) {
        const entry: QuickTaskEntry = { key: `${wf.id}:${task.id}`, wf, task, multi }
        if (currentUrl && task.matches.length > 0 && urlMatchesAny(currentUrl, task.matches)) {
          hit.push(entry)
        } else {
          rest.push(entry)
        }
      }
    }
    // 站点专属规则排在 <all_urls> 通用插件前面
    hit.sort((a, b) => {
      const aSpecific = !a.task.matches.includes('<all_urls>') ? 1 : 0
      const bSpecific = !b.task.matches.includes('<all_urls>') ? 1 : 0
      return bSpecific - aSpecific
    })
    return { matched: hit, others: rest }
  }, [state.workflows, currentUrl])

  const activeRuns = state.activeRuns ?? []

  const runZeroParam = (entry: QuickTaskEntry): void => {
    const { key, wf, task } = entry
    setRunningKey(key)
    setQuickResults((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
    const target =
      task.targetMode === 'pure'
        ? ({ mode: 'pure', background: true } as const)
        : task.targetMode === 'new-tab'
          ? ({ mode: 'new-tab', background: true } as const)
          : ({ mode: 'tab', currentTab: true, tabId: activeTab?.id, background: false } as const)

    void window.browser
      .runWorkflow({ workflow: wf.id, task: task.id, inputs: {}, target })
      .then((res) => {
        setQuickResults((prev) => ({ ...prev, [key]: res }))
      })
      .catch((reason: unknown) => {
        const raw = reason instanceof Error ? reason.message : t('market.runFailed')
        const clean = raw.replace(/^Error invoking remote method '[^']+': Error: /, '') || t('market.runFailed')
        setQuickResults((prev) => ({ ...prev, [key]: { ok: false, error: clean } }))
      })
      .finally(() => setRunningKey((cur) => (cur === key ? '' : cur)))
  }

  const renderItem = (entry: QuickTaskEntry, isMatched: boolean) => {
    const { key, wf, task, multi } = entry
    const expanded = expandedKey === key || expandedKey === wf.id
    const liveRun = activeRuns.find((r) => r.workflowId === wf.id && (!r.taskId || r.taskId === task.id))
    const busy = runningKey === key || Boolean(liveRun)
    const isSpecific = isMatched && !task.matches.includes('<all_urls>')
    const matchText = formatMatchSummary(task.matches)
    const quickRes = quickResults[key]
    const titleText = multi ? `${wf.name} · ${task.name}` : wf.name
    const subText = task.description || wf.remark

    return (
      <div key={key} className="overflow-hidden rounded-xl border border-border/80 bg-bp-surface">
        <div className="flex items-center gap-2.5 p-2.5">
          <WorkflowMark icon={wf.icon} site={task.site || wf.site}>
            <Workflow className="size-4" />
          </WorkflowMark>
          <button
            type="button"
            onClick={() => setExpandedKey(expanded ? '' : key)}
            className="min-w-0 flex-1 text-left"
          >
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13px] font-semibold text-foreground">{titleText}</span>
              {isSpecific && (
                <span className="shrink-0 rounded-full bg-bp-agent/14 px-1.5 py-0 text-[10px] font-medium text-bp-agent">
                  {t('workflow.quick.siteMatch')}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
              <span className="font-mono text-[10.5px]">
                {task.targetMode === 'pure'
                  ? t('workflow.target.badgePure')
                  : task.targetMode === 'new-tab'
                    ? t('workflow.target.badgeNewTab')
                    : matchText === '<all_urls>'
                      ? t('workflow.target.badgeAllPages')
                      : matchText}
              </span>
              {subText && <span className="truncate">· {subText}</span>}
            </div>
          </button>

          {busy ? (
            <Button
              type="button"
              variant="destructive"
              size="xs"
              className="shrink-0 gap-1"
              onClick={() => void window.browser.cancelWorkflow({ runId: liveRun?.runId, workflowId: wf.id })}
            >
              <Square className="size-2.5 fill-current" />
              {t('workflow.run.stop')}
            </Button>
          ) : task.params.length === 0 && (task.targetMode !== 'active-page' || Boolean(activeTab)) ? (
            <Button
              type="button"
              size="xs"
              className="shrink-0 gap-1"
              onClick={() => runZeroParam(entry)}
            >
              <Play className="size-3 fill-current" />
              {t('market.run')}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="shrink-0 gap-1"
              onClick={() => setExpandedKey(expanded ? '' : key)}
            >
              <ChevronDown className={`size-3 transition-transform ${expanded ? 'rotate-180' : ''}`} />
              {t('market.run')}
            </Button>
          )}
        </div>

        {expanded && (
          <div className="border-t border-border/75 bg-bp-canvas/55 p-2.5">
            <WorkflowUse
              workflow={wf}
              state={state}
              fixedTab={task.targetMode === 'active-page' && isMatched ? activeTab : undefined}
              fixedTaskId={task.id}
              compact
            />
          </div>
        )}

        {!expanded && quickRes && (
          <div className="border-t border-border/75 bg-bp-canvas/55 p-2.5">
            <ResultWorkbench result={quickRes} compact />
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      data-origin="top-end"
      className="bp-popup-shadow bp-pop-in absolute z-20 flex max-h-[78vh] flex-col overflow-hidden rounded-2xl border border-border bg-bp-elevated text-foreground"
      style={{ left, top, width }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div className="flex items-center gap-2 border-b border-border/80 px-3.5 py-2.5">
        <Workflow className="size-4 shrink-0 text-bp-agent" />
        <span className="text-sm font-semibold">{t('workflow.quick.title')}</span>
        {currentHost && (
          <span className="inline-flex max-w-36 items-center gap-1 truncate rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
            <Globe className="size-2.5 shrink-0 text-bp-agent" />
            <span className="truncate">{currentHost}</span>
          </span>
        )}
        <span className="flex-1" />
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="gap-1 text-xs"
          onClick={() => {
            void window.browser.openRuns()
            close()
          }}
        >
          <Activity className="size-3.5" />
        </Button>
        <Button type="button" variant="ghost" size="icon-xs" onClick={close}>
          <X className="size-3.5" />
        </Button>
      </div>

      {activeRuns.length > 0 && (
        <div className="border-b border-bp-agent/25 bg-bp-agent/10 px-3.5 py-2">
          {activeRuns.map((run) => (
            <div key={run.runId} className="flex items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <span className="bp-pulse size-2 shrink-0 rounded-full bg-bp-agent" />
                <span className="truncate font-medium tabular-nums">
                  {run.workflowName} ({run.stepIndex}/{run.totalSteps} · {run.nodeTitle})
                </span>
              </div>
              <Button
                type="button"
                variant="destructive"
                size="xs"
                className="shrink-0 gap-1"
                onClick={() => void window.browser.cancelWorkflow({ runId: run.runId })}
              >
                <Square className="size-2.5 fill-current" />
                {t('workflow.run.stop')}
              </Button>
            </div>
          ))}
        </div>
      )}

      <div className="bp-scroll-contain grid min-h-0 flex-1 gap-2.5 overflow-y-auto p-3">
        {currentUrl ? (
          <div className="grid gap-2">
            <div className="flex items-center justify-between px-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
              <span>{t('workflow.quick.matchedSection', { count: matched.length })}</span>
            </div>
            {matched.length > 0 ? (
              matched.map((entry) => renderItem(entry, true))
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-bp-canvas/60 px-3 py-4 text-center text-xs text-muted-foreground">
                {t('workflow.quick.noneMatched')}
              </div>
            )}
          </div>
        ) : null}

        {others.length > 0 && (
          <div className="grid gap-2">
            {currentUrl ? (
              <button
                type="button"
                onClick={() => setShowOthers((cur) => !cur)}
                className="flex items-center justify-between rounded-lg px-1 py-1 text-[11px] font-medium tabular-nums text-muted-foreground hover:text-foreground"
              >
                <span>{t('workflow.quick.otherSection', { count: others.length })}</span>
                <ChevronDown className={`size-3.5 transition-transform ${showOthers || matched.length === 0 ? 'rotate-180' : ''}`} />
              </button>
            ) : null}
            {(!currentUrl || showOthers || matched.length === 0) && others.map((entry) => renderItem(entry, false))}
          </div>
        )}

        {state.workflows.length === 0 && (
          <div className="py-8 text-center text-xs text-muted-foreground">{t('marketPage.noneInstalled')}</div>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-border/80 bg-bp-canvas/60 px-3.5 py-2">
        <span className="text-[11px] tabular-nums text-muted-foreground">
          {t('marketPage.installedCount', { count: state.workflows.length })}
        </span>
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="gap-1 text-xs"
          onClick={() => {
            void window.browser.openMarket()
            close()
          }}
        >
          <span>{t('workflow.quick.openMarket')}</span>
          <ExternalLink className="size-3" />
        </Button>
      </div>
    </div>
  )
}
