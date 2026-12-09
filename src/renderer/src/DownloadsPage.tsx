import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Copy,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Film,
  FolderOpen,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  XCircle
} from 'lucide-react'
import type { DownloadItem, UiState } from '../../shared/types'
import { Button } from '@/components/ui/button'
import { MiddleTruncate } from '@/components/ui/middle-truncate'
import { Progress } from '@/components/ui/progress'
import { TipButton } from '@/components/ui/tip-button'
import i18n from './i18n'

function sizeText(bytes: number): string {
  if (bytes <= 0) return ''
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

function stateText(item: DownloadItem): string {
  if (item.state === 'progressing') {
    const pct = item.totalBytes > 0 ? ` · ${Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100))}%` : ''
    return i18n.t('downloads.progress', {
      done: sizeText(item.receivedBytes),
      total: item.totalBytes > 0 ? ` / ${sizeText(item.totalBytes)}` : '',
      pct
    })
  }
  if (item.state === 'paused') return i18n.t('downloads.paused', { done: sizeText(item.receivedBytes) })
  if (item.state === 'completed') return i18n.t('downloads.completed', { done: sizeText(item.receivedBytes) })
  if (item.state === 'cancelled') return i18n.t('downloads.cancelled')
  return item.error ? i18n.t('downloads.failed', { error: item.error }) : i18n.t('downloads.failedPlain')
}

function FileBadge({ name }: { name: string }) {
  const lower = name.toLowerCase()
  if (/\.(xlsx|xls|csv|tsv)$/.test(lower)) {
    return (
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
        <FileSpreadsheet className="size-4" />
      </span>
    )
  }
  if (/\.(zip|tar|gz|7z|rar)$/.test(lower)) {
    return (
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
        <FileArchive className="size-4" />
      </span>
    )
  }
  if (/\.(mp4|webm|mkv|mov|mp3|wav)$/.test(lower)) {
    return (
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-violet-500/12 text-violet-600 dark:text-violet-400">
        <Film className="size-4" />
      </span>
    )
  }
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-bp-agent/12 text-bp-agent">
      <FileText className="size-4" />
    </span>
  )
}

function Row({ item }: { item: DownloadItem }) {
  const pct = item.totalBytes > 0 ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100)) : -1
  const active = item.state === 'progressing' || item.state === 'paused'
  return (
    <div className="flex items-start gap-3.5 rounded-2xl border border-border bg-bp-surface p-4">
      <FileBadge name={item.name} />
      <div className="grid min-w-0 flex-1 gap-1.5">
        <div className="flex items-center gap-2">
          <MiddleTruncate text={item.name} tailChars={14} className="min-w-0 flex-1 text-sm font-semibold text-foreground" />
          <span className="flex shrink-0 items-center gap-1">
            {item.state === 'progressing' && Boolean(item.canPause) && (
              <TipButton
                label={i18n.t('downloads.action.pause')}
                variant="ghost"
                size="icon-sm"
                onClick={() => void window.browser.pauseDownload(item.id)}
              >
                <Pause className="size-3.5" />
              </TipButton>
            )}
            {item.state === 'paused' && (
              <TipButton
                label={i18n.t('downloads.action.resume')}
                variant="ghost"
                size="icon-sm"
                onClick={() => void window.browser.resumeDownload(item.id)}
              >
                <Play className="size-3.5" />
              </TipButton>
            )}
            {active && (
              <TipButton
                label={i18n.t('downloads.action.cancel')}
                variant="ghost"
                size="icon-sm"
                onClick={() => void window.browser.cancelDownload(item.id)}
              >
                <XCircle className="size-3.5" />
              </TipButton>
            )}
            {(item.state === 'failed' || item.state === 'cancelled') && Boolean(item.canRetry) && (
              <TipButton
                label={i18n.t('downloads.action.retry')}
                variant="ghost"
                size="icon-sm"
                onClick={() => void window.browser.retryDownload(item.id)}
              >
                <RotateCcw className="size-3.5" />
              </TipButton>
            )}
            {item.state === 'completed' && (
              <>
                <TipButton
                  label={i18n.t('downloads.action.open')}
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => void window.browser.openDownload(item.id)}
                >
                  <Download className="size-3.5" />
                </TipButton>
                <TipButton
                  label={i18n.t('downloads.action.show')}
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => void window.browser.showDownload(item.id)}
                >
                  <FolderOpen className="size-3.5" />
                </TipButton>
              </>
            )}
            {item.url && (
              <TipButton
                label={i18n.t('downloads.action.copyLink')}
                variant="ghost"
                size="icon-sm"
                onClick={() => void window.browser.copyDownloadLink(item.id)}
              >
                <Copy className="size-3.5" />
              </TipButton>
            )}
          </span>
        </div>

        {active &&
          (pct >= 0 ? (
            <Progress value={pct} className="h-1.5" />
          ) : (
            <Progress className="h-1.5 [&>[data-slot=progress-indicator]]:w-1/3 [&>[data-slot=progress-indicator]]:animate-pulse" />
          ))}

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 font-medium tabular-nums">
            {item.state === 'progressing' && <Loader2 className="size-3 animate-spin text-bp-agent" />}
            {item.state === 'completed' && <CheckCircle2 className="size-3 text-bp-success" />}
            {(item.state === 'failed' || item.state === 'cancelled') && <XCircle className="size-3 text-destructive" />}
            {stateText(item)}
          </span>
          {item.path && (
            <MiddleTruncate
              text={item.path}
              tailChars={22}
              className="min-w-0 flex-1 font-mono text-[11px] text-muted-foreground/85"
            />
          )}
        </div>
      </div>
    </div>
  )
}

export function DownloadsPage({ state: external }: { state?: UiState }) {
  const [local, setLocal] = useState<UiState | null>(null)
  useEffect(() => {
    if (external) return
    void window.browser.getState().then(setLocal)
    return window.browser.onState(setLocal)
  }, [external])
  const state = external ?? local
  if (!state) return <div className="h-full bg-bp-canvas" />
  const downloads = state.downloads
  return (
    <div className="bp-scroll-page h-full overflow-y-auto bg-bp-canvas text-foreground">
      <div className="border-b border-border/80 bg-bp-surface/70 px-6 py-4">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl bg-bp-agent/12 text-bp-agent">
              <Download className="size-4" />
            </span>
            <h1 className="text-base font-semibold">{i18n.t('downloads.title')}</h1>
            {downloads.length > 0 && (
              <span className="rounded-full bg-secondary px-2 py-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                {downloads.length}
              </span>
            )}
          </div>
          {downloads.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => void window.browser.clearDownloads()}>
              {i18n.t('downloads.clear')}
            </Button>
          )}
        </div>
      </div>

      <div className="mx-auto grid max-w-3xl gap-3 px-6 py-6">
        {downloads.length === 0 && (
          <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-border bg-bp-surface py-16 text-center">
            <Download className="size-6 text-muted-foreground/50" />
            <p className="max-w-md px-4 text-sm text-muted-foreground">{i18n.t('downloads.empty')}</p>
          </div>
        )}
        {downloads.map((item) => (
          <Row key={item.id} item={item} />
        ))}
      </div>
    </div>
  )
}
