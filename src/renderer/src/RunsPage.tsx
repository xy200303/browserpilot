import { useEffect, useMemo, useState } from 'react'
import { Activity, Camera, CheckCircle2, FileText, Workflow, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { UiState } from '../../shared/types'
import { Button } from '@/components/ui/button'
import i18n from './i18n'

type RunLog = {
  id: string
  workflowId: string
  at: number
  ok: boolean
  node?: string
  title?: string
  error?: string
  screenshot?: string
  outputs?: Record<string, unknown>
  files?: string[]
}

export function RunsPage({ state: external, tabUrl }: { state?: UiState; tabUrl?: string }) {
  useTranslation()
  const filterId = tabUrl && tabUrl.includes('workflow=') ? tabUrl.split('workflow=')[1] : undefined
  const [local, setLocal] = useState<UiState | null>(null)
  const [runs, setRuns] = useState<RunLog[]>([])
  const [statusFilter, setStatusFilter] = useState<'all' | 'ok' | 'failed'>('all')

  useEffect(() => {
    if (external) return
    void window.browser.getState().then(setLocal)
    return window.browser.onState(setLocal)
  }, [external])

  const state = external ?? local
  useEffect(() => {
    let alive = true
    void window.browser
      .listRuns(filterId)
      .then((items) => {
        if (alive) setRuns(items as RunLog[])
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [state?.runRevision, state?.workflows.length, filterId])

  const workflowNames = useMemo(() => new Map((state?.workflows ?? []).map((w) => [w.id, w.name])), [state?.workflows])
  if (!state) return <div className="h-full bg-bp-canvas" />

  const nameOf = (id: string): string => workflowNames.get(id) || id
  const passedCount = runs.filter((r) => r.ok).length
  const failedCount = runs.length - passedCount
  const visible = runs.filter((r) => (statusFilter === 'all' ? true : statusFilter === 'ok' ? r.ok : !r.ok))

  return (
    <div className="h-full overflow-y-auto bg-bp-canvas text-foreground">
      <div className="border-b border-border/80 bg-bp-surface/70 px-6 py-4">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl bg-bp-agent/12 text-bp-agent">
              <Activity className="size-4" />
            </span>
            <div>
              <h1 className="text-base font-semibold">
                {filterId ? i18n.t('main.runs.titleWith', { name: nameOf(filterId) }) : i18n.t('main.runs.title')}
              </h1>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-border/80 bg-bp-canvas p-1 text-xs">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                statusFilter === 'all' ? 'bg-bp-surface text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {i18n.t('marketPage.all')} ({runs.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('ok')}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                statusFilter === 'ok' ? 'bg-bp-surface text-bp-success' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {i18n.t('workflow.run.ok')} ({passedCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('failed')}
              className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                statusFilter === 'failed' ? 'bg-bp-surface text-destructive' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {i18n.t('workflow.run.failed')} ({failedCount})
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-3xl gap-3 px-6 py-6">
        {visible.length === 0 && (
          <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-border bg-bp-surface py-16 text-center">
            <Activity className="size-6 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">{i18n.t('main.runs.empty')}</p>
          </div>
        )}

        {visible.map((run) => {
          const hasOutputs = Boolean(run.outputs && Object.keys(run.outputs).length > 0)
          const canOpenFlow = workflowNames.has(run.workflowId)
          return (
            <article key={run.id} className="grid gap-2.5 rounded-2xl border border-border bg-bp-surface p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {run.ok ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-bp-success/12 px-2 py-0.5 text-xs font-medium text-bp-success">
                    <CheckCircle2 className="size-3.5" />
                    {i18n.t('workflow.run.ok')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-destructive/12 px-2 py-0.5 text-xs font-medium text-destructive">
                    <XCircle className="size-3.5" />
                    {i18n.t('workflow.run.failed')}
                  </span>
                )}
                <span className="font-semibold text-foreground">{nameOf(run.workflowId)}</span>
                {run.node && (
                  <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                    {i18n.t('main.runs.node', { name: run.node })}
                  </span>
                )}
                <span className="ml-auto font-mono text-xs text-muted-foreground">{new Date(run.at).toLocaleString()}</span>
                {canOpenFlow && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="gap-1 text-xs"
                    onClick={() => void window.browser.openWorkflow(run.workflowId)}
                  >
                    <Workflow className="size-3" />
                    {i18n.t('marketPage.openCanvas')}
                  </Button>
                )}
              </div>

              {run.error && (
                <div className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {run.error}
                </div>
              )}

              {hasOutputs && (
                <pre className="max-h-44 overflow-auto whitespace-pre-wrap rounded-xl border border-border/75 bg-bp-canvas p-3 font-mono text-[11.5px] text-foreground">
                  {JSON.stringify(run.outputs, null, 2)}
                </pre>
              )}

              {run.files && run.files.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {run.files.map((file) => (
                    <span
                      key={file}
                      title={file}
                      className="inline-flex max-w-full items-center gap-1.5 truncate rounded-lg border border-border/80 bg-bp-canvas px-2.5 py-1 font-mono text-[11px] text-muted-foreground"
                    >
                      <FileText className="size-3 shrink-0 text-bp-agent" />
                      <span className="truncate">{file}</span>
                    </span>
                  ))}
                </div>
              )}

              {run.screenshot && (
                <div
                  title={run.screenshot}
                  className="inline-flex max-w-full items-center gap-1.5 truncate rounded-lg bg-secondary/70 px-2.5 py-1 font-mono text-[11px] text-muted-foreground"
                >
                  <Camera className="size-3 shrink-0 text-amber-500" />
                  <span className="truncate">{i18n.t('main.runs.screenshot', { path: run.screenshot })}</span>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </div>
  )
}
