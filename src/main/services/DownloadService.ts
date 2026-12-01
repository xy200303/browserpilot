import { createHash } from 'crypto'
import { app, clipboard, shell, type DownloadItem as ElectronDownloadItem } from 'electron'
import { createReadStream, existsSync, mkdirSync, statSync } from 'fs'
import { basename, dirname, extname, isAbsolute, join } from 'path'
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

export type DownloadExpectation = {
  expectId: string
  tabId?: string
  envId?: string
  savePath: string
  urlContains?: string
  overwrite?: boolean
  createdAt: number
  expiresAt: number
  matchedAt?: number
  downloadId?: string
}

export type CompletedDownloadSummary = {
  id: string
  expectId?: string
  tabId?: string
  env?: string
  name: string
  url: string
  path: string
  bytes: number
  md5?: string
  sha256?: string
  state: DownloadItem['state']
  error?: string
}

const entries = new Map<string, Entry>()
const order: string[] = []
const expectations = new Map<string, DownloadExpectation>()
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

function pruneExpectations(): void {
  const now = Date.now()
  for (const [id, exp] of expectations) {
    // 未命中且已过期，或已命中超过 10 分钟的预约记录自动回收
    if (!exp.matchedAt && now > exp.expiresAt) {
      expectations.delete(id)
    } else if (exp.matchedAt && now - exp.matchedAt > 10 * 60_000) {
      expectations.delete(id)
    }
  }
}

export function armDownloadExpectation(options: {
  tabId?: string
  envId?: string
  savePath: string
  urlContains?: string
  overwrite?: boolean
  ttlSeconds?: number
}): DownloadExpectation {
  pruneExpectations()
  const cleanPath = options.savePath.trim()
  if (!isAbsolute(cleanPath)) {
    throw new Error(mt('main.tc.absPath', { path: cleanPath }))
  }
  const ttlMs = Math.max(5, Math.min(600, options.ttlSeconds ?? 120)) * 1000
  const now = Date.now()
  const exp: DownloadExpectation = {
    expectId: createId('exp'),
    tabId: options.tabId,
    envId: options.envId,
    savePath: cleanPath,
    urlContains: options.urlContains?.trim() || undefined,
    overwrite: options.overwrite,
    createdAt: now,
    expiresAt: now + ttlMs
  }
  expectations.set(exp.expectId, exp)
  return exp
}

function resolveSaveDestination(savePath: string, suggestedName: string, overwrite?: boolean): string {
  const safeName = basename(suggestedName || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_') || mt('main.placeholder.unnamedFile')
  const looksLikeDir =
    /[\\/]$/.test(savePath) ||
    (() => {
      try {
        return existsSync(savePath) && statSync(savePath).isDirectory()
      } catch {
        return false
      }
    })()

  if (looksLikeDir) {
    mkdirSync(savePath, { recursive: true })
    let target = join(savePath, safeName)
    if (overwrite) return target
    let n = 1
    while (existsSync(target)) {
      const dot = safeName.lastIndexOf('.')
      target = join(savePath, dot > 0 ? `${safeName.slice(0, dot)} (${n})${safeName.slice(dot)}` : `${safeName} (${n})`)
      n += 1
    }
    return target
  }

  mkdirSync(dirname(savePath), { recursive: true })
  if (overwrite !== false || !existsSync(savePath)) {
    return savePath
  }
  const dir = dirname(savePath)
  const base = basename(savePath)
  let target = savePath
  let n = 1
  while (existsSync(target)) {
    const dot = base.lastIndexOf('.')
    target = join(dir, dot > 0 ? `${base.slice(0, dot)} (${n})${base.slice(dot)}` : `${base} (${n})`)
    n += 1
  }
  return target
}

/**
 * 在 Electron `will-download` 触发时按 tabId / envId 匹配单次预约路径，绝不改动全局下载目录。
 */
export function consumeDownloadExpectation(
  tabId: string | undefined,
  envId: string,
  url: string,
  suggestedName: string
): { expectId: string; targetPath: string; bind: (downloadId: string) => void } | null {
  pruneExpectations()
  let matched: DownloadExpectation | undefined
  for (const exp of expectations.values()) {
    if (exp.matchedAt) continue
    if (exp.urlContains && !url.toLowerCase().includes(exp.urlContains.toLowerCase())) continue
    if (exp.tabId) {
      if (tabId === exp.tabId) {
        matched = exp
        break
      }
      // 某些站点点击导出会临时打开同环境的下载子窗口（没有独立 tabId），此时按同 envId 兜底命中
      if (!tabId && exp.envId && exp.envId === envId) {
        matched = exp
        break
      }
    } else if (!exp.envId || exp.envId === envId) {
      matched = exp
      break
    }
  }
  if (!matched) return null
  matched.matchedAt = Date.now()
  const targetPath = resolveSaveDestination(matched.savePath, suggestedName, matched.overwrite)
  return {
    expectId: matched.expectId,
    targetPath,
    bind: (downloadId: string) => {
      matched!.downloadId = downloadId
    }
  }
}

async function computeFileDigests(filePath: string): Promise<{ bytes: number; md5: string; sha256: string }> {
  const bytes = statSync(filePath).size
  const md5 = createHash('md5')
  const sha256 = createHash('sha256')
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => {
      md5.update(chunk)
      sha256.update(chunk)
    })
    stream.on('end', () => resolve())
    stream.on('error', reject)
  })
  return { bytes, md5: md5.digest('hex'), sha256: sha256.digest('hex') }
}

export async function awaitDownloadResult(idOrExpectId: string, waitSeconds = 60): Promise<CompletedDownloadSummary> {
  pruneExpectations()
  const waitMs = Math.max(1, Math.min(300, waitSeconds)) * 1000
  const deadline = Date.now() + waitMs
  let expectId: string | undefined

  while (Date.now() < deadline) {
    let dlId = idOrExpectId
    if (idOrExpectId.startsWith('exp-')) {
      expectId = idOrExpectId
      const exp = expectations.get(idOrExpectId)
      if (!exp) {
        throw new Error(`Download expectation not found or expired: ${idOrExpectId}`)
      }
      if (!exp.downloadId) {
        await new Promise((resolve) => setTimeout(resolve, 150))
        continue
      }
      dlId = exp.downloadId
    }

    const entry = entryOf(dlId)
    if (!entry) {
      throw new Error(mt('main.tc.noDownload', { id: dlId }))
    }
    const { item } = entry
    if (item.state === 'progressing' || item.state === 'paused') {
      await new Promise((resolve) => setTimeout(resolve, 200))
      continue
    }

    if (item.state === 'completed' && item.path && existsSync(item.path)) {
      const digests = await computeFileDigests(item.path)
      return {
        id: item.id,
        ...(expectId ? { expectId } : {}),
        ...(item.tabId ? { tabId: item.tabId } : {}),
        ...(item.envId ? { env: item.envId } : {}),
        name: item.name,
        url: item.url,
        path: item.path,
        bytes: digests.bytes,
        md5: digests.md5,
        sha256: digests.sha256,
        state: item.state
      }
    }

    return {
      id: item.id,
      ...(expectId ? { expectId } : {}),
      ...(item.tabId ? { tabId: item.tabId } : {}),
      ...(item.envId ? { env: item.envId } : {}),
      name: item.name,
      url: item.url,
      path: item.path,
      bytes: item.receivedBytes,
      state: item.state,
      ...(item.error ? { error: item.error } : {})
    }
  }

  if (idOrExpectId.startsWith('exp-')) {
    expectations.delete(idOrExpectId)
    throw new Error(`Timed out after ${Math.round(waitMs / 1000)}s waiting for expected download (${idOrExpectId})`)
  }
  throw new Error(`Timed out after ${Math.round(waitMs / 1000)}s waiting for download ${idOrExpectId} to finish`)
}

export function downloadBegin(
  name: string,
  url: string,
  path = '',
  totalBytes = 0,
  retry?: () => void,
  native?: ElectronDownloadItem,
  envId?: string,
  tabId?: string
): string {
  const id = createId('dl')
  entries.set(id, {
    item: {
      id,
      name,
      url,
      path,
      envId,
      tabId,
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
  emitEvent('download', { env: envId, tabId, payload: { phase: 'started', id, name, url, path, totalBytes } })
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
  if (path && existsSync(path)) {
    try {
      entry.item.receivedBytes = statSync(path).size
    } catch {
      /* ignore */
    }
  }
  entry.item.doneAt = Date.now()
  emit()
  emitEvent('download', {
    env: entry.item.envId,
    tabId: entry.item.tabId,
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
  emitEvent('download', { env: entry.item.envId, tabId: entry.item.tabId, payload: { phase: 'failed', id, name: entry.item.name, error } })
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

export function registerSessionDownload(item: ElectronDownloadItem, savePath: string, envId?: string, tabId?: string): string {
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
  const id = downloadBegin(raw.includes('?') || !raw ? fallbackName : raw, url, savePath, 0, retry, item, envId, tabId)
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
  return id
}
