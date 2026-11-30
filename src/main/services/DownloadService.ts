import { app, clipboard, shell, type DownloadItem as ElectronDownloadItem } from 'electron'
import { mkdirSync } from 'fs'
import { extname } from 'path'
import type { DownloadItem } from '@shared/types'
import { createId } from '../ids'
import { bridge } from '../runtime'
import { storage } from './store'
import { sessionForEnv } from './env-path'
import { emit as emitEvent } from './events'
import { mt } from '../i18n'

export type { DownloadItem }

type Entry = {
  item: DownloadItem
  native?: ElectronDownloadItem
  retry?: () => void
  lastEmitAt?: number
}

const entries = new Map<string, Entry>()
const order: string[] = []
let progressTimer: ReturnType<typeof setTimeout> | null = null

const DANGEROUS_OPEN_EXTS = new Set([
  '.exe', '.msi', '.msp', '.bat', '.cmd', '.com', '.scr', '.pif',
  '.ps1', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh', '.hta',
  '.lnk', '.reg', '.cpl', '.jar', '.app', '.command', '.sh'
])

function emit(): void {
  if (progressTimer) {
    clearTimeout(progressTimer)
    progressTimer = null
  }
  bridge.broadcast()
}

function emitProgressThrottled(entry: Entry): void {
  const now = Date.now()
  if (entry.lastEmitAt && now - entry.lastEmitAt < 250) {
    if (!progressTimer) {
      progressTimer = setTimeout(() => {
        progressTimer = null
        bridge.broadcast()
      }, 250)
      progressTimer.unref?.()
    }
    return
  }
  entry.lastEmitAt = now
  bridge.broadcast()
}

function entryOf(id: string): Entry | undefined {
  return entries.get(id)
}

export function listDownloads(): DownloadItem[] {
  return order.map((id) => entries.get(id)!.item).filter(Boolean)
}

/**
 * 默认下载目录跟着系统走：Windows 的「下载」、macOS 的 Downloads、
 * Linux 的 XDG 下载目录（通常是 ~/Downloads）。
 */
export function defaultDownloadDir(): string {
  return app.getPath('downloads')
}

export function downloadTargetDir(): string {
  const custom = storage.settings.downloadDir.trim()
  if (custom) {
    try {
      mkdirSync(custom, { recursive: true })
      return custom
    } catch {
      // 自定义目录不可用（盘符拔掉、无权限）时退回系统下载目录，不让下载直接失败
    }
  }
  const dir = defaultDownloadDir()
  mkdirSync(dir, { recursive: true })
  return dir
}

export function downloadBegin(name: string, url: string, path = '', totalBytes = 0, retry?: () => void, native?: ElectronDownloadItem, envId?: string): string {
  const id = createId('dl')
  entries.set(id, {
    item: {
      id,
      name,
      url,
      path,
      envId,
      totalBytes,
      receivedBytes: 0,
      state: 'progressing',
      canPause: Boolean(native),
      canRetry: Boolean(retry),
      startedAt: Date.now()
    },
    native,
    retry
  })
  order.unshift(id)
  while (order.length > 100) {
    const last = order.pop()!
    entries.delete(last)
  }
  emit()
  emitEvent('download', { env: envId, payload: { phase: 'started', id, name, url, totalBytes } })
  return id
}

export function downloadProgress(id: string, receivedBytes: number, totalBytes?: number): void {
  const entry = entryOf(id)
  if (!entry || entry.item.state !== 'progressing') return
  entry.item.receivedBytes = receivedBytes
  if (totalBytes) entry.item.totalBytes = totalBytes
  emitProgressThrottled(entry)
}

export function downloadDone(id: string, path: string): void {
  const entry = entryOf(id)
  if (!entry) return
  entry.item.state = 'completed'
  entry.item.path = path
  entry.item.doneAt = Date.now()
  emit()
  emitEvent('download', {
    env: entry.item.envId,
    payload: { phase: 'done', id, name: entry.item.name, path, bytes: entry.item.receivedBytes }
  })
}

export function downloadFail(id: string, error: string): void {
  const entry = entryOf(id)
  if (!entry) return
  entry.item.state = 'failed'
  entry.item.error = error
  entry.item.doneAt = Date.now()
  emit()
  emitEvent('download', { env: entry.item.envId, payload: { phase: 'failed', id, name: entry.item.name, error } })
}

export function downloadsClear(): void {
  for (const [id, entry] of entries) {
    if (entry.item.state !== 'progressing' && entry.item.state !== 'paused') {
      entries.delete(id)
    }
  }
  for (let i = order.length - 1; i >= 0; i -= 1) {
    if (!entries.has(order[i])) order.splice(i, 1)
  }
  emit()
}

export function downloadForget(id: string): boolean {
  const entry = entryOf(id)
  if (!entry) return false
  if (entry.item.state === 'progressing' || entry.item.state === 'paused') return false
  entries.delete(id)
  const at = order.indexOf(id)
  if (at >= 0) order.splice(at, 1)
  emit()
  return true
}

export function downloadOpen(id: string, fromAgent = false): void {
  const entry = entryOf(id)
  if (!entry?.item.path) return
  if (fromAgent && DANGEROUS_OPEN_EXTS.has(extname(entry.item.path).toLowerCase())) {
    shell.showItemInFolder(entry.item.path)
    return
  }
  void shell.openPath(entry.item.path)
}

export function downloadShow(id: string): void {
  const entry = entryOf(id)
  if (entry?.item.path) shell.showItemInFolder(entry.item.path)
}

export function downloadCopyLink(id: string): void {
  const entry = entryOf(id)
  if (entry?.item.url) clipboard.writeText(entry.item.url)
}

export function downloadPause(id: string): void {
  const entry = entryOf(id)
  if (entry?.native && entry.item.state === 'progressing') {
    entry.native.pause()
    entry.item.state = 'paused'
    emit()
  }
}

export function downloadResume(id: string): void {
  const entry = entryOf(id)
  if (entry?.native && entry.item.state === 'paused') {
    entry.native.resume()
    entry.item.state = 'progressing'
    emit()
  }
}

export function downloadCancel(id: string): void {
  const entry = entryOf(id)
  if (!entry) return
  if (entry.native) entry.native.cancel()
  entry.item.state = 'cancelled'
  entry.item.doneAt = Date.now()
  emit()
}

export function downloadRetry(id: string): void {
  const entry = entryOf(id)
  if (entry?.retry) entry.retry()
}

export function registerSessionDownload(item: ElectronDownloadItem, savePath: string, envId?: string): void {
  const fallbackName = (() => {
    try {
      const base = decodeURIComponent(new URL(item.getURL()).pathname.split('/').filter(Boolean).pop() || '')
      if (base) return base
    } catch {
      /* 不是合法 URL */
    }
    return mt('main.downloads.fileName')
  })()
  const raw = item.getFilename() || ''
  const url = item.getURL()
  const retry = /^https?:/i.test(url)
    ? () => {
        sessionForEnv(envId || 'env-default').downloadURL(url)
      }
    : undefined
  const id = downloadBegin(raw.includes('?') || !raw ? fallbackName : raw, url, savePath, 0, retry, item, envId)
  const entry = entryOf(id)
  item.on('updated', (_event, state) => {
    if (!entry) return
    if (state === 'interrupted') {
      downloadFail(id, mt('main.downloads.interrupted'))
      return
    }
    if (entry.item.state === 'paused') return
    downloadProgress(id, item.getReceivedBytes(), item.getTotalBytes())
  })
  item.once('done', (_event, state) => {
    if (state === 'completed') downloadDone(id, item.getSavePath())
    else if (state === 'cancelled') {
      const e = entryOf(id)
      if (e && e.item.state !== 'cancelled') downloadFail(id, mt('main.downloads.cancelled'))
    } else downloadFail(id, mt('main.downloads.interrupted'))
  })
}
