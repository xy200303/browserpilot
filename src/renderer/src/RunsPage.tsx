import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { UiState } from '../../shared/types'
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
  useEffect(() => {
    if (external) return
    void window.browser.getState().then(setLocal)
    return window.browser.onState(setLocal)
  }, [external])
  const state = external ?? local
  useEffect(() => {
    let alive = true
    void window.browser.listRuns(filterId).then((items) => {
      if (alive) setRuns(items as RunLog[])
    }).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [state?.runRevision, state?.workflows.length, filterId])
  const workflowNames = useMemo(() => new Map((state?.workflows ?? []).map((w) => [w.id, w.name])), [state?.workflows])
  if (!state) return <div className="h-full bg-white" />
  const nameOf = (id: string): string => workflowNames.get(id) || id
  return (
    <div className="h-full overflow-auto bg-neutral-50 p-6">
      <div className="mx-auto grid max-w-2xl gap-3">
        <h1 className="text-lg font-semibold">{filterId ? i18n.t('main.runs.titleWith', { name: nameOf(filterId) }) : i18n.t('main.runs.title')}</h1>
        {runs.length === 0 && (
          <div className="rounded-lg border border-dashed border-neutral-300 bg-white py-16 text-center text-sm text-neutral-400">
            {i18n.t('main.runs.empty')}
          </div>
        )}
        {runs.map((run) => (
          <div key={run.id} className="grid gap-1 rounded-lg border border-neutral-200 bg-white p-3 text-sm">
            <div className="flex items-center gap-2">
              {run.ok
                ? <CheckCircle2 size={15} className="shrink-0 text-green-600" />
                : <XCircle size={15} className="shrink-0 text-red-500" />}
              <span className="font-medium">{nameOf(run.workflowId)}</span>
              <span className="text-xs text-neutral-500">{new Date(run.at).toLocaleString()}</span>
              {run.node && <span className="text-xs text-neutral-500">{i18n.t('main.runs.node', { name: run.node })}</span>}
            </div>
            {run.error && <p className="text-xs text-red-500">{run.error}</p>}
            {run.outputs && Object.keys(run.outputs).length > 0 && (
              <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded bg-neutral-50 p-2 text-xs">{JSON.stringify(run.outputs, null, 1)}</pre>
            )}
            {run.files && run.files.length > 0 && <p className="truncate text-xs text-neutral-500">{run.files.join('、')}</p>}
            {run.screenshot && <p className="truncate text-xs text-neutral-400">{i18n.t('main.runs.screenshot', { path: run.screenshot })}</p>}
          </div>
        ))}
      </div>
    </div>
  )
}
