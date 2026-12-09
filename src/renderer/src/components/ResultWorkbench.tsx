import { useEffect, useMemo, useState } from 'react'
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Square,
  Terminal,
  XCircle
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ArtifactPreview, WorkflowArtifact, WorkflowLogEntry, WorkflowRunResult } from '../../../shared/types'
import { Button } from '@/components/ui/button'
import { MiddleTruncate } from '@/components/ui/middle-truncate'
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control'
import { StatefulLabel } from '@/components/ui/stateful-label'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatDuration(ms?: number): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return ''
  if (ms < 1000) return `${Math.round(ms)}ms`
  return `${(ms / 1000).toFixed(2)}s`
}

function hostOf(url?: string): string {
  if (!url) return ''
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

function artifactTone(kind: WorkflowArtifact['kind']): string {
  if (kind === 'csv') return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
  if (kind === 'video') return 'bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/25'
  if (kind === 'image') return 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/25'
  if (kind === 'json') return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25'
  return 'bg-bp-agent/12 text-bp-agent border-bp-agent/25'
}

function ArtifactIcon({ kind }: { kind: WorkflowArtifact['kind'] }) {
  if (kind === 'csv') return <FileSpreadsheet className="size-4 shrink-0" />
  if (kind === 'video') return <Film className="size-4 shrink-0" />
  if (kind === 'image') return <ImageIcon className="size-4 shrink-0" />
  return <FileText className="size-4 shrink-0" />
}

function isObjectRowArray(value: unknown): value is Record<string, unknown>[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((row) => Boolean(row) && typeof row === 'object' && !Array.isArray(row))
  )
}

function isMatrixArray(value: unknown): value is unknown[][] {
  return Array.isArray(value) && value.length > 0 && value.every((row) => Array.isArray(row))
}

function cellString(val: unknown): string {
  if (val == null) return ''
  if (typeof val === 'string') return val
  if (typeof val === 'number' || typeof val === 'boolean') return String(val)
  try {
    return JSON.stringify(val)
  } catch {
    return String(val)
  }
}

export function ResultWorkbench({
  result,
  workflowName,
  timestamp,
  compact = false
}: {
  result: WorkflowRunResult
  workflowName?: string
  timestamp?: number
  compact?: boolean
}) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'smart' | 'logs' | 'json'>('smart')
  const [onlyPrint, setOnlyPrint] = useState(false)
  const [copied, setCopied] = useState('')

  const artifacts = result.artifacts ?? []
  const artifactPaths = useMemo(() => new Set(artifacts.map((a) => a.path)), [artifacts])
  const logs = result.logs ?? []
  const printLogs = useMemo(() => logs.filter((item) => item.level !== 'step'), [logs])
  const outputs = result.outputs ?? {}
  const outputEntries = useMemo(() => Object.entries(outputs), [outputs])
  const hasOutputs = outputEntries.length > 0

  const { scalars, tables, blocks } = useMemo(() => {
    const sc: Array<[string, string | number | boolean]> = []
    const tb: Array<{ key: string; headers: string[]; rows: string[][] }> = []
    const bl: Array<{ key: string; text: string; isCode: boolean }> = []

    for (const [key, val] of outputEntries) {
      if (typeof val === 'string' && artifactPaths.has(val.trim())) {
        continue
      }
      if (typeof val === 'boolean' || typeof val === 'number') {
        sc.push([key, val])
      } else if (typeof val === 'string') {
        if (val.length <= 100 && !val.includes('\n')) {
          sc.push([key, val])
        } else {
          bl.push({ key, text: val, isCode: false })
        }
      } else if (isObjectRowArray(val)) {
        const cols = Array.from(new Set(val.slice(0, 20).flatMap((r) => Object.keys(r))))
        const rows = val.slice(0, 20).map((r) => cols.map((c) => cellString(r[c])))
        tb.push({ key, headers: cols, rows })
      } else if (isMatrixArray(val)) {
        const width = Math.max(1, ...val.slice(0, 20).map((r) => r.length))
        const headers = Array.from({ length: width }, (_, idx) => `#${idx + 1}`)
        const rows = val.slice(0, 20).map((r) => headers.map((_, idx) => cellString(r[idx])))
        tb.push({ key, headers, rows })
      } else if (val !== undefined) {
        bl.push({ key, text: JSON.stringify(val, null, 2), isCode: true })
      }
    }
    return { scalars: sc, tables: tb, blocks: bl }
  }, [outputEntries, artifactPaths])

  const copyText = (key: string, text: string): void => {
    void navigator.clipboard?.writeText(text)
    setCopied(key)
    window.setTimeout(() => setCopied((cur) => (cur === key ? '' : cur)), 1500)
  }

  const ok = result.ok !== false && !result.cancelled
  const cancelled = Boolean(result.cancelled)
  const duration = formatDuration(result.durationMs)
  const host = hostOf(result.targetUrl)
  const showInlinePrints =
    tab === 'smart' && printLogs.length > 0 && scalars.length === 0 && tables.length === 0 && blocks.length === 0 && artifacts.length === 0
  const boxRadius = compact ? 'rounded-lg' : 'rounded-xl'

  const viewOptions = useMemo(() => {
    const opts: SegmentedOption<'smart' | 'logs' | 'json'>[] = [
      { value: 'smart', label: t('workflow.wb.smartView') }
    ]
    if (logs.length > 0) {
      opts.push({
        value: 'logs',
        label: (
          <>
            <Terminal className="size-3" />
            <span>{t('workflow.wb.logs')}</span>
            {printLogs.length > 0 && (
              <span className="rounded-full bg-bp-agent/15 px-1 font-mono text-[10px] tabular-nums text-bp-agent">
                {printLogs.length}
              </span>
            )}
          </>
        )
      })
    }
    if (hasOutputs) {
      opts.push({
        value: 'json',
        label: (
          <>
            <Code2 className="size-3" />
            <span>JSON</span>
          </>
        )
      })
    }
    return opts
  }, [logs.length, printLogs.length, hasOutputs, t])

  return (
    <div
      className={
        compact
          ? 'grid gap-2.5 text-xs text-foreground'
          : 'grid gap-3 rounded-2xl border border-border bg-bp-surface p-3.5 text-xs text-foreground'
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        {ok ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-bp-success/14 px-2.5 py-0.5 text-xs font-medium text-bp-success">
            <CheckCircle2 className="size-3.5" />
            {t('workflow.run.ok')}
          </span>
        ) : cancelled ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
            <Square className="size-3 fill-current" />
            {t('workflow.run.cancelled')}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-destructive/14 px-2.5 py-0.5 text-xs font-medium text-destructive">
            <XCircle className="size-3.5" />
            {t('workflow.run.failed')}
          </span>
        )}

        {workflowName && <span className="text-[13px] font-semibold text-foreground">{workflowName}</span>}

        {result.node && !ok && (
          <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
            {t('main.runs.node', { name: result.node })}
          </span>
        )}

        {duration && (
          <span
            className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground ${
              compact ? 'border border-border/70 bg-bp-surface' : 'bg-bp-canvas'
            }`}
          >
            {duration}
          </span>
        )}

        {host && (
          <span
            className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground ${
              compact ? 'border border-border/70 bg-bp-surface' : 'bg-bp-canvas'
            }`}
          >
            {host}
          </span>
        )}

        {timestamp && (
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{new Date(timestamp).toLocaleString()}</span>
        )}

        <div className="ml-auto flex items-center gap-1">
          {viewOptions.length > 1 && (
            <SegmentedControl
              size="xs"
              surface="canvas"
              value={tab}
              onValueChange={setTab}
              options={viewOptions}
            />
          )}
        </div>
      </div>

      {!ok && result.error && (
        <div
          className={`${boxRadius} border px-3 py-2 text-xs leading-relaxed ${
            cancelled
              ? 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300'
              : 'border-destructive/25 bg-destructive/10 text-destructive'
          }`}
        >
          {result.error}
        </div>
      )}

      {tab === 'smart' && (
        <div className="grid gap-2.5">
          {artifacts.length > 0 && (
            <div className="grid gap-2">
              {artifacts.map((artifact) => (
                <ArtifactCard
                  key={artifact.path}
                  artifact={artifact}
                  autoPreview={!compact && artifact.kind === 'csv'}
                  compact={compact}
                />
              ))}
            </div>
          )}

          {scalars.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {scalars.map(([key, val]) => (
                <div
                  key={key}
                  className={`${boxRadius} border border-border/75 ${compact ? 'bg-bp-surface' : 'bg-bp-canvas'} px-3 py-2`}
                >
                  <div className="truncate text-[11px] text-muted-foreground">{key}</div>
                  <div className="mt-0.5 truncate font-mono text-[12.5px] font-semibold tabular-nums text-foreground">
                    {typeof val === 'boolean' ? (val ? 'true' : 'false') : String(val)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tables.map((tbl) => (
            <div
              key={tbl.key}
              className={`overflow-hidden ${boxRadius} border border-border/80 ${compact ? 'bg-bp-surface' : 'bg-bp-canvas'}`}
            >
              <div className="flex items-center justify-between border-b border-border/70 px-3 py-1.5">
                <span className="font-medium text-foreground">
                  {tbl.key}{' '}
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">({tbl.rows.length})</span>
                </span>
                <CopyMiniButton
                  copied={copied === `tbl:${tbl.key}`}
                  onClick={() =>
                    copyText(
                      `tbl:${tbl.key}`,
                      [tbl.headers.join('\t'), ...tbl.rows.map((r) => r.join('\t'))].join('\n')
                    )
                  }
                />
              </div>
              <DataTable headers={tbl.headers} rows={tbl.rows} />
            </div>
          ))}

          {blocks.map((blk) => (
            <div
              key={blk.key}
              className={`overflow-hidden ${boxRadius} border border-border/80 ${compact ? 'bg-bp-surface' : 'bg-bp-canvas'}`}
            >
              <div className="flex items-center justify-between border-b border-border/70 px-3 py-1.5">
                <span className="font-medium text-foreground">{blk.key}</span>
                <CopyMiniButton copied={copied === `blk:${blk.key}`} onClick={() => copyText(`blk:${blk.key}`, blk.text)} />
              </div>
              <pre
                className={`bp-scroll-contain max-h-48 overflow-auto p-3 whitespace-pre-wrap text-foreground ${
                  blk.isCode ? 'font-mono text-[11px]' : 'text-xs leading-relaxed'
                }`}
              >
                {blk.text}
              </pre>
            </div>
          ))}

          {showInlinePrints && (
            <LogConsole
              logs={printLogs}
              copied={copied === 'inline-logs'}
              compact={compact}
              onCopy={(txt) => copyText('inline-logs', txt)}
            />
          )}

          {result.screenshot && <FailureScreenshotCard path={result.screenshot} compact={compact} />}

          {ok &&
            artifacts.length === 0 &&
            scalars.length === 0 &&
            tables.length === 0 &&
            blocks.length === 0 &&
            printLogs.length === 0 && (
              <p className="text-xs text-muted-foreground">{t('market.runDone')}</p>
            )}
        </div>
      )}

      {tab === 'logs' && (
        <div className="grid gap-2">
          {printLogs.length > 0 && (
            <SegmentedControl
              size="xs"
              surface="canvas"
              className="w-fit"
              value={onlyPrint ? 'prints' : 'all'}
              onValueChange={(next) => setOnlyPrint(next === 'prints')}
              options={[
                {
                  value: 'all',
                  activeClassName: 'text-bp-agent',
                  label: (
                    <span className="tabular-nums">
                      {t('workflow.wb.allLogs')} ({logs.length})
                    </span>
                  )
                },
                {
                  value: 'prints',
                  activeClassName: 'text-bp-agent',
                  label: (
                    <span className="tabular-nums">
                      {t('workflow.wb.onlyPrints')} ({printLogs.length})
                    </span>
                  )
                }
              ]}
            />
          )}
          <LogConsole
            logs={onlyPrint ? printLogs : logs}
            copied={copied === 'all-logs'}
            compact={compact}
            onCopy={(txt) => copyText('all-logs', txt)}
          />
        </div>
      )}

      {tab === 'json' && (
        <div
          className={`relative overflow-hidden ${boxRadius} border border-border/80 ${compact ? 'bg-bp-surface' : 'bg-bp-canvas'}`}
        >
          <CopyMiniButton
            copied={copied === 'json'}
            className="absolute top-2 right-2 border border-border/70 bg-bp-surface px-2 py-0.5"
            onClick={() => copyText('json', JSON.stringify(outputs, null, 2))}
          />
          <pre className="bp-scroll-contain max-h-52 overflow-auto p-3 font-mono text-[11px] whitespace-pre-wrap text-foreground">
            {JSON.stringify(outputs, null, 2)}
          </pre>
        </div>
      )}
    </div>
  )
}

function CopyMiniButton({
  copied,
  onClick,
  className = ''
}: {
  copied: boolean
  onClick: () => void
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-bp-surface hover:text-foreground ${className}`}
    >
      <StatefulLabel
        active={copied ? 'copied' : 'idle'}
        items={[
          {
            key: 'idle',
            content: (
              <>
                <Copy className="size-3" />
                {t('workflow.wb.copy')}
              </>
            )
          },
          {
            key: 'copied',
            content: (
              <>
                <Check className="size-3 text-bp-success" />
                <span className="text-bp-success">{t('workflow.wb.copied')}</span>
              </>
            )
          }
        ]}
      />
    </button>
  )
}

function ArtifactCard({
  artifact,
  autoPreview,
  compact = false
}: {
  artifact: WorkflowArtifact
  autoPreview: boolean
  compact?: boolean
}) {
  const { t } = useTranslation()
  const canPreview = artifact.kind === 'csv' || artifact.kind === 'image' || artifact.kind === 'json' || artifact.kind === 'markdown'
  const [open, setOpen] = useState(autoPreview)
  const [preview, setPreview] = useState<ArtifactPreview | null>(null)

  useEffect(() => {
    if (!open || !canPreview || preview) return
    let alive = true
    void window.browser
      .previewArtifact(artifact.path)
      .then((res) => {
        if (alive) setPreview(res)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [open, canPreview, artifact.path, preview])

  return (
    <div
      className={`overflow-hidden ${compact ? 'rounded-lg bg-bp-surface' : 'rounded-xl bg-bp-canvas'} border border-border/85`}
    >
      <div className="flex flex-wrap items-center gap-2.5 px-3 py-2">
        <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10.5px] font-semibold ${artifactTone(artifact.kind)}`}>
          <ArtifactIcon kind={artifact.kind} />
          {artifact.ext}
        </span>
        <div className="min-w-0 flex-1">
          <MiddleTruncate
            text={artifact.name}
            tailChars={12}
            title={artifact.path}
            className="flex text-[12.5px] font-medium text-foreground"
          />
          <div className="flex min-w-0 items-center gap-1 font-mono text-[10.5px] tabular-nums text-muted-foreground">
            <span className="shrink-0">{formatBytes(artifact.bytes)} ·</span>
            <MiddleTruncate text={artifact.path} tailChars={18} className="min-w-0 flex-1" />
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {canPreview && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="gap-1 text-[11px]"
              onClick={() => setOpen((cur) => !cur)}
            >
              <ChevronDown className={`size-3 transition-transform ${open ? 'rotate-180' : ''}`} />
              {t('workflow.wb.preview')}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="gap-1 text-[11px]"
            onClick={() => void window.browser.openArtifact(artifact.path)}
          >
            <ExternalLink className="size-3" />
            {t('workflow.wb.openFile')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="gap-1 text-[11px]"
            title={t('workflow.wb.revealFolder')}
            onClick={() => void window.browser.showArtifact(artifact.path)}
          >
            <FolderOpen className="size-3.5" />
          </Button>
        </div>
      </div>

      {open && preview && preview.kind === 'csv' && (
        <div className="border-t border-border/75 bg-bp-surface/50">
          <DataTable headers={preview.headers} rows={preview.rows} />
          <div className="border-t border-border/60 px-3 py-1 text-[10.5px] text-muted-foreground">
            {t('workflow.wb.csvRows', { shown: preview.rows.length, total: preview.totalRows })}
          </div>
        </div>
      )}

      {open && preview && preview.kind === 'image' && (
        <div className="border-t border-border/75 bg-bp-surface/50 p-2.5">
          <img src={preview.dataUrl} alt={artifact.name} className="max-h-56 rounded-lg border border-border/60 object-contain" />
        </div>
      )}

      {open && preview && preview.kind === 'text' && (
        <pre className="max-h-44 overflow-auto border-t border-border/75 bg-bp-surface/50 p-3 font-mono text-[11px] whitespace-pre-wrap text-foreground">
          {preview.text}
        </pre>
      )}
    </div>
  )
}

function FailureScreenshotCard({ path, compact = false }: { path: string; compact?: boolean }) {
  const { t } = useTranslation()
  const [dataUrl, setDataUrl] = useState('')

  useEffect(() => {
    let alive = true
    void window.browser
      .previewArtifact(path)
      .then((res) => {
        if (alive && res.kind === 'image') setDataUrl(res.dataUrl)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [path])

  return (
    <div className={`overflow-hidden ${compact ? 'rounded-lg bg-bp-surface' : 'rounded-xl bg-bp-canvas'} border border-border/80`}>
      <div className="flex items-center justify-between gap-2 px-3 py-1.5">
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-mono text-[11px] text-muted-foreground">
          <Camera className="size-3.5 shrink-0 text-amber-500" />
          <span className="truncate">{t('workflow.wb.failureShot')}</span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <Button type="button" variant="ghost" size="xs" className="gap-1 text-[11px]" onClick={() => void window.browser.openArtifact(path)}>
            <ExternalLink className="size-3" />
            {t('workflow.wb.openFile')}
          </Button>
          <Button type="button" variant="ghost" size="xs" onClick={() => void window.browser.showArtifact(path)}>
            <FolderOpen className="size-3.5" />
          </Button>
        </div>
      </div>
      {dataUrl && (
        <button
          type="button"
          onClick={() => void window.browser.openArtifact(path)}
          className="block w-full border-t border-border/70 bg-bp-surface/50 p-2 text-left"
        >
          <img src={dataUrl} alt="" className="max-h-48 rounded-lg border border-border/60 object-contain" />
        </button>
      )}
    </div>
  )
}

function DataTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  if (!headers.length && !rows.length) return null
  return (
    <div className="bp-scroll-contain max-h-52 overflow-auto">
      <table className="w-full border-collapse text-left text-[11.5px]">
        {headers.length > 0 && (
          <thead className="sticky top-0 bg-bp-surface text-[11px] text-muted-foreground">
            <tr>
              {headers.map((h, idx) => (
                <th key={`${h}-${idx}`} className="border-b border-border/75 px-2.5 py-1.5 font-medium whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody className="divide-y divide-border/50">
          {rows.map((row, rIdx) => (
            <tr key={rIdx} className="hover:bg-bp-surface-hover/50">
              {headers.map((_, cIdx) => (
                <td key={cIdx} className="max-w-56 truncate px-2.5 py-1.5 text-foreground" title={row[cIdx] ?? ''}>
                  {row[cIdx] ?? ''}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function LogConsole({
  logs,
  copied,
  compact = false,
  onCopy
}: {
  logs: WorkflowLogEntry[]
  copied: boolean
  compact?: boolean
  onCopy: (text: string) => void
}) {
  const { t } = useTranslation()
  const formatted = useMemo(
    () =>
      logs
        .map((entry) => {
          const ts = new Date(entry.at).toTimeString().slice(0, 8)
          const tag = entry.level === 'step' ? 'STEP' : entry.level.toUpperCase()
          const prefix = entry.nodeTitle ? `[${entry.nodeTitle}] ` : ''
          return `${ts} ${tag} ${prefix}${entry.text}`
        })
        .join('\n'),
    [logs]
  )

  return (
    <div className={`overflow-hidden ${compact ? 'rounded-lg bg-bp-surface' : 'rounded-xl bg-bp-canvas'} border border-border/80`}>
      <div className="flex items-center justify-between border-b border-border/70 px-3 py-1.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
          <Terminal className="size-3.5 text-bp-agent" />
          {t('workflow.wb.logs')}
        </span>
        <CopyMiniButton copied={copied} onClick={() => onCopy(formatted)} />
      </div>
      <div className="bp-scroll-contain grid max-h-48 gap-1 overflow-y-auto p-2.5 font-mono text-[11px]">
        {logs.map((entry, idx) => {
          const ts = new Date(entry.at).toTimeString().slice(0, 8)
          const tone =
            entry.level === 'error'
              ? 'text-destructive'
              : entry.level === 'warn'
                ? 'text-amber-600 dark:text-amber-400'
                : entry.level === 'step'
                  ? 'text-muted-foreground'
                  : 'text-foreground'
          return (
            <div key={idx} className={`flex items-start gap-2 leading-relaxed ${tone}`}>
              <span className="shrink-0 text-[10px] text-muted-foreground/75">{ts}</span>
              <span
                className={`shrink-0 rounded px-1 py-0 text-[9.5px] font-semibold ${
                  entry.level === 'step'
                    ? 'bg-secondary text-muted-foreground'
                    : entry.level === 'error'
                      ? 'bg-destructive/15 text-destructive'
                      : entry.level === 'warn'
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'bg-bp-agent/15 text-bp-agent'
                }`}
              >
                {entry.level === 'step' ? 'STEP' : 'PRINT'}
              </span>
              <span className="min-w-0 flex-1 break-words whitespace-pre-wrap">
                {entry.nodeTitle && entry.level !== 'step' ? `[${entry.nodeTitle}] ` : ''}
                {entry.text}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
