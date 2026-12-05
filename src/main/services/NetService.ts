import type { Session } from 'electron'
import { randomBytes } from 'crypto'
import { mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { CaptureInfo } from '@shared/types'
import { createId } from '../ids'
import { findTab, findTabByWebContentsId } from '../runtime'
import { holdDebugger, onDebuggerMessage, releaseDebugger } from './debugger'
import { emit } from './events'
import { mt } from '../i18n'

export type Capture = CaptureInfo & {
  requestHeaders: Record<string, string>
  responseHeaders?: Record<string, string>
  postData?: string
  body?: string
  errorText?: string
  canceled?: boolean
  startedAt?: number
}

export type NetLogEntry = {
  id: string
  method: string
  url: string
  status?: number
  resourceType: string
  mimeType?: string
  error?: string
  requestHeaders: Record<string, string>
  requestBody?: {
    format: 'json' | 'json_array' | 'form' | 'multipart' | 'raw'
    keys?: string[]
    count?: number
    length: number
    preview?: string
  }
  responsePreview?: string
}

export type NetLogOptions = {
  filter?: string
  status?: number | 'error'
  types?: string[]
  limit?: number
  autoStart?: boolean
}

export type NetLogResult = {
  recording: boolean
  autoStarted: boolean
  entries: NetLogEntry[]
  recentPerformanceUrls?: Array<{ url: string; initiatorType: string; status?: number; durationMs: number }>
}

const captures = new Map<string, Capture[]>()
/** tabId → envId。抓包时记下来，发事件时不用每条都去全表找标签。 */
const watching = new Map<string, string>()
const listeners = new Map<string, () => void>()
const mockListeners = new Map<string, () => void>()
const requestOwners = new Map<string, { tabId: string; id: string; item: Capture }>()

const MAX_CAPTURES = 400
const MAX_PASSIVE_PER_TAB = 100
const MAX_BODY_BYTES = 12 * 1024 * 1024
const MAX_POST_DATA_CHARS = 16_384
const MAX_OWNERS = 20_000

const observedSessions = new WeakSet<Session>()
const passiveCaptures = new Map<string, NetLogEntry[]>()
const passiveInFlight = new Map<number, NetLogEntry>()

function mapWebRequestType(rt?: string): string {
  switch (rt) {
    case 'xhr':
      return 'XHR'
    case 'mainFrame':
      return 'Document'
    case 'subFrame':
      return 'SubDocument'
    case 'script':
      return 'Script'
    case 'stylesheet':
      return 'Stylesheet'
    case 'image':
      return 'Image'
    case 'media':
      return 'Media'
    case 'webSocket':
      return 'WebSocket'
    default:
      return rt || 'Other'
  }
}

/** 挂载零开销只读监听：即使未提前开启 net_start，也能记录最近 XHR/Fetch 的方法、URL、状态码与脱敏请求头。 */
export function attachPassiveNetObserver(ses: Session): void {
  if (observedSessions.has(ses)) return
  observedSessions.add(ses)

  ses.webRequest.onSendHeaders((details) => {
    if (!details.webContentsId || !details.url.startsWith('http')) return
    const tab = findTabByWebContentsId(details.webContentsId)
    if (!tab) return
    const entry: NetLogEntry = {
      id: createId('req'),
      method: details.method || 'GET',
      url: details.url,
      resourceType: mapWebRequestType(details.resourceType),
      requestHeaders: redactHeaders(details.requestHeaders)
    }
    let list = passiveCaptures.get(tab.id)
    if (!list) {
      list = []
      passiveCaptures.set(tab.id, list)
    }
    list.unshift(entry)
    if (list.length > MAX_PASSIVE_PER_TAB) list.length = MAX_PASSIVE_PER_TAB
    passiveInFlight.set(details.id, entry)
    if (passiveInFlight.size > MAX_OWNERS) {
      const oldest = passiveInFlight.keys().next().value
      if (oldest !== undefined) passiveInFlight.delete(oldest)
    }
  })

  ses.webRequest.onCompleted((details) => {
    const entry = passiveInFlight.get(details.id)
    if (!entry) return
    entry.status = details.statusCode
    passiveInFlight.delete(details.id)
  })

  ses.webRequest.onErrorOccurred((details) => {
    const entry = passiveInFlight.get(details.id)
    if (!entry) return
    entry.error = details.error
    passiveInFlight.delete(details.id)
  })
}

const SENSITIVE_HEADER_RE =
  /(^|[-_])(cookie|set-cookie|authorization|proxy-authorization|token|csrf|xsrf|secret|apikey|api-key|password|passwd|session)($|[-_])/i

const SENSITIVE_JSON_KEY_RE =
  /"([^"]*(?:cookie|authorization|token|secret|password|passwd|api[-_]?key)[^"]*)"\s*:\s*"([^"]*)"/gi

export function redactHeaders(headers?: Record<string, string>): Record<string, string> {
  if (!headers) return {}
  const out: Record<string, string> = {}
  for (const [key, raw] of Object.entries(headers)) {
    const val = String(raw ?? '')
    if (SENSITIVE_HEADER_RE.test(key)) {
      out[key] = `[REDACTED len=${val.length}]`
    } else {
      out[key] = val.length > 240 ? `${val.slice(0, 240)}...` : val
    }
  }
  return out
}

export function redactSensitiveText(raw: string, maxLen = 500): string {
  const masked = raw.replace(SENSITIVE_JSON_KEY_RE, (_all, k: string, v: string) => `"${k}":"[REDACTED len=${v.length}]"`)
  return masked.length > maxLen ? `${masked.slice(0, maxLen)}...` : masked
}

function summarizePostData(postData?: string): NetLogEntry['requestBody'] {
  if (!postData) return undefined
  const length = postData.length
  const trimmed = postData.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown
      if (Array.isArray(parsed)) {
        return {
          format: 'json_array',
          count: parsed.length,
          length,
          preview: redactSensitiveText(trimmed, 320)
        }
      }
      if (parsed && typeof parsed === 'object') {
        return {
          format: 'json',
          keys: Object.keys(parsed as Record<string, unknown>).slice(0, 40),
          length,
          preview: redactSensitiveText(trimmed, 320)
        }
      }
    } catch {
      /* 非完整 JSON 按原始文本摘要处理 */
    }
  }
  if (/content-disposition:\s*form-data/i.test(postData)) {
    const names = [...postData.matchAll(/\bname="([^"]+)"/gi)].map((m) => m[1])
    return {
      format: 'multipart',
      keys: [...new Set(names)].slice(0, 40),
      length
    }
  }
  if (trimmed.includes('=') && !trimmed.includes('\n')) {
    try {
      const params = new URLSearchParams(trimmed)
      const keys = [...new Set([...params.keys()])]
      if (keys.length > 0) {
        for (const k of keys) {
          if (SENSITIVE_HEADER_RE.test(k)) params.set(k, '[REDACTED]')
        }
        const safeStr = params.toString()
        return {
          format: 'form',
          keys: keys.slice(0, 40),
          length,
          preview: safeStr.length > 320 ? `${safeStr.slice(0, 320)}...` : safeStr
        }
      }
    } catch {
      /* ignore */
    }
  }
  return {
    format: 'raw',
    length,
    preview: redactSensitiveText(trimmed, 320)
  }
}

function listOf(tabId: string): Capture[] {
  let list = captures.get(tabId)
  if (!list) {
    list = []
    captures.set(tabId, list)
  }
  return list
}

function trimCaptures(tabId: string): void {
  const list = captures.get(tabId)
  if (!list) return
  let bytes = 0
  for (const item of list) bytes += (item.body?.length ?? 0) + (item.postData?.length ?? 0)
  while (list.length > MAX_CAPTURES || (bytes > MAX_BODY_BYTES && list.length > 1)) {
    const removed = list.pop()
    if (!removed) break
    bytes -= (removed.body?.length ?? 0) + (removed.postData?.length ?? 0)
  }
}

/** 关闭/休眠标签时释放抓包正文和请求索引，避免长会话里只增不减。 */
export function clearCaptures(tabId: string): void {
  captures.delete(tabId)
  passiveCaptures.delete(tabId)
  watching.delete(tabId)
  mockRules.delete(tabId)
  listeners.get(tabId)?.()
  listeners.delete(tabId)
  mockListeners.get(tabId)?.()
  mockListeners.delete(tabId)
  for (const [requestId, owner] of requestOwners) {
    if (owner.tabId === tabId) requestOwners.delete(requestId)
  }
}

export function isWatching(tabId: string): boolean {
  return watching.has(tabId)
}

export async function netStart(tabId: string): Promise<void> {
  const found = findTab(tabId)
  if (!found?.tab.view) throw new Error(mt('main.err.noTab', { id: tabId }))
  if (watching.has(tabId)) return
  const wc = found.tab.view.webContents
  const dbg = holdDebugger(wc)
  try {
    await dbg.sendCommand('Network.enable')
  } catch (error) {
    // 握手失败要把租约还回去：否则 debugger 永久挂在标签上，
    // 后面的 net_stop 因为没进 watching 也不会 release。
    releaseDebugger(wc)
    throw error
  }
  listeners.set(tabId, onDebuggerMessage(wc, (method, params) => onMessage(tabId, method, params)))
  watching.set(tabId, found.tab.envId)
}

export function netStop(tabId: string): void {
  const wasWatching = watching.delete(tabId)
  listeners.get(tabId)?.()
  listeners.delete(tabId)
  const found = findTab(tabId)
  const wc = found?.tab.view?.webContents
  if (wc && !wc.isDestroyed()) {
    if (wasWatching && wc.debugger.isAttached()) {
      void wc.debugger.sendCommand('Network.disable').catch(() => undefined)
    }
    if (wasWatching) releaseDebugger(wc)
  }
}

export function netList(tabId: string, urlContains?: string): CaptureInfo[] {
  return (captures.get(tabId) ?? [])
    .filter((item) => !urlContains || item.url.includes(urlContains))
    .map(({ requestHeaders: _h, responseHeaders: _r, postData: _p, body: _b, errorText: _e, canceled: _c, startedAt: _s, ...info }) => info)
}

export function netGet(reqId: string): Capture | undefined {
  for (const list of captures.values()) {
    const found = list.find((item) => item.id === reqId)
    if (found) {
      return {
        ...found,
        requestHeaders: redactHeaders(found.requestHeaders),
        ...(found.responseHeaders ? { responseHeaders: redactHeaders(found.responseHeaders) } : {})
      }
    }
  }
  return undefined
}

export async function netLog(tabId: string, options: NetLogOptions = {}): Promise<NetLogResult> {
  const found = findTab(tabId)
  if (!found?.tab.view) throw new Error(mt('main.err.noTab', { id: tabId }))
  const wasRecording = watching.has(tabId)
  let autoStarted = false
  if (!wasRecording && options.autoStart !== false) {
    await netStart(tabId)
    autoStarted = true
  }

  const limit = Math.max(1, Math.min(100, Math.floor(options.limit ?? 30)))
  const needle = options.filter?.trim().toLowerCase() ?? ''
  const rawTypes = options.types?.length ? options.types.map((t) => t.toLowerCase()) : ['xhr', 'fetch']
  const allowAllTypes = rawTypes.includes('all') || rawTypes.includes('*')

  const matched = (captures.get(tabId) ?? []).filter((item) => {
    if (!allowAllTypes && !rawTypes.includes((item.resourceType || '').toLowerCase())) return false
    if (needle && !item.url.toLowerCase().includes(needle) && !item.method.toLowerCase().includes(needle)) return false
    if (options.status === 'error') {
      return (item.status !== undefined && item.status >= 400) || Boolean(item.errorText)
    }
    if (typeof options.status === 'number') {
      return item.status === options.status
    }
    return true
  })

  const entries: NetLogEntry[] = matched.slice(0, limit).map((item) => ({
    id: item.id,
    method: item.method,
    url: item.url,
    ...(item.status !== undefined ? { status: item.status } : {}),
    resourceType: item.resourceType,
    ...(item.mimeType ? { mimeType: item.mimeType } : {}),
    ...(item.errorText ? { error: item.errorText } : {}),
    requestHeaders: redactHeaders(item.requestHeaders),
    ...(item.postData ? { requestBody: summarizePostData(item.postData) } : {}),
    ...(item.body ? { responsePreview: redactSensitiveText(item.body, 500) } : {})
  }))

  // 合并未开启 CDP 抓包前的轻量会话记录，保证第一次排查 403/500 时无需重放就能直接看到真实网关 URL、方法与状态码
  if (entries.length === 0) {
    const passiveMatched = (passiveCaptures.get(tabId) ?? []).filter((item) => {
      if (!allowAllTypes && !rawTypes.includes((item.resourceType || '').toLowerCase())) return false
      if (needle && !item.url.toLowerCase().includes(needle) && !item.method.toLowerCase().includes(needle)) return false
      if (options.status === 'error') {
        return (item.status !== undefined && item.status >= 400) || Boolean(item.error)
      }
      if (typeof options.status === 'number') {
        return item.status === options.status
      }
      return true
    })
    entries.push(...passiveMatched.slice(0, limit))
  }

  let recentPerformanceUrls: NetLogResult['recentPerformanceUrls']
  if (!wasRecording && entries.length === 0) {
    try {
      const wc = found.tab.view.webContents
      if (!wc.isDestroyed()) {
        const filterJson = JSON.stringify(needle)
        const statusArg = JSON.stringify(options.status ?? null)
        recentPerformanceUrls = (await wc.executeJavaScript(
          `(() => {
            const needle = ${filterJson};
            const statusFilter = ${statusArg};
            const list = (performance.getEntriesByType('resource') || [])
              .filter((e) => e && (e.initiatorType === 'xmlhttprequest' || e.initiatorType === 'fetch'))
              .map((e) => ({
                url: String(e.name || ''),
                initiatorType: String(e.initiatorType || ''),
                status: typeof e.responseStatus === 'number' && e.responseStatus > 0 ? e.responseStatus : undefined,
                durationMs: Math.round(Number(e.duration || 0))
              }))
              .filter((item) => {
                if (needle && !item.url.toLowerCase().includes(needle)) return false;
                if (statusFilter === 'error' && item.status !== undefined) return item.status >= 400;
                if (typeof statusFilter === 'number' && item.status !== undefined) return item.status === statusFilter;
                return true;
              });
            return list.slice(-${limit}).reverse();
          })()`,
          true
        )) as NetLogResult['recentPerformanceUrls']
      }
    } catch {
      /* 页面正在跳转或沙箱限制时忽略兜底性能表 */
    }
  }

  return {
    recording: watching.has(tabId),
    autoStarted,
    entries,
    ...(recentPerformanceUrls?.length ? { recentPerformanceUrls } : {})
  }
}

export function netExport(tabId: string, dir: string): string {
  const entries = listOf(tabId).map((item) => ({
    startedDateTime: new Date(item.startedAt ?? Date.now()).toISOString(),
    request: {
      method: item.method,
      url: item.url,
      headers: Object.entries(item.requestHeaders).map(([name, value]) => ({ name, value })),
      ...(item.postData ? { postData: { mimeType: item.requestHeaders['content-type'] ?? item.requestHeaders['Content-Type'] ?? '', text: item.postData } } : {})
    },
    response: {
      status: item.status ?? 0,
      statusText: '',
      headers: Object.entries(item.responseHeaders ?? {}).map(([name, value]) => ({ name, value })),
      content: { mimeType: item.mimeType ?? '', text: item.body ?? '' }
    },
    time: 0
  }))
  mkdirSync(dir, { recursive: true })
  const path = join(dir, `net-${randomBytes(4).toString('hex')}.har`)
  writeFileSync(path, JSON.stringify({ log: { version: '1.2', creator: { name: 'BrowserPilot', version: '0.1.0' }, entries } }, null, 2))
  return path
}

function onMessage(tabId: string, method: string, params: unknown): void {
  if (!watching.has(tabId)) return
  const env = watching.get(tabId)
  const data = params as {
    requestId?: string
    type?: string
    errorText?: string
    canceled?: boolean
    request?: { method?: string; url?: string; headers?: Record<string, string>; postData?: string }
    response?: { status?: number; mimeType?: string; headers?: Record<string, string> }
  }
  if (method === 'Network.requestWillBeSent' && data.requestId && data.request?.url) {
    const list = listOf(tabId)
    list.unshift({
      id: createId('req'),
      tabId,
      method: data.request.method ?? 'GET',
      url: data.request.url,
      resourceType: data.type ?? 'Other',
      requestHeaders: data.request.headers ?? {},
      postData: typeof data.request.postData === 'string' ? data.request.postData.slice(0, MAX_POST_DATA_CHARS) : undefined,
      startedAt: Date.now()
    })
    trimCaptures(tabId)
    const created = list[0]
    requestOwners.set(data.requestId, { tabId, id: created.id, item: created })
    if (requestOwners.size > MAX_OWNERS) {
      const oldest = requestOwners.keys().next().value
      if (oldest) requestOwners.delete(oldest)
    }
    // 事件跟着抓包开关走：没在抓包的页面不往缓冲里灌数据
    emit('net.request', {
      env,
      tabId,
      payload: { reqId: created.id, method: created.method, url: created.url, resourceType: created.resourceType }
    })
  }
  if (method === 'Network.responseReceived' && data.requestId && data.response) {
    const owner = requestOwners.get(data.requestId)
    if (!owner || owner.tabId !== tabId) return
    const item = owner.item
    item.status = data.response.status
    item.mimeType = data.response.mimeType
    item.responseHeaders = data.response.headers
    emit('net.response', {
      env,
      tabId,
      payload: {
        reqId: item.id,
        url: item.url,
        status: item.status ?? 0,
        mimeType: item.mimeType ?? '',
        resourceType: item.resourceType
      }
    })
  }
  if (method === 'Network.loadingFinished' && data.requestId) {
    const owner = requestOwners.get(data.requestId)
    if (!owner || owner.tabId !== tabId) return
    const item = owner.item
    const mime = (item.mimeType ?? '').toLowerCase()
    const rt = (item.resourceType ?? '').toLowerCase()
    if (mime.includes('json') || mime.includes('xml') || mime.startsWith('text/') || rt === 'xhr' || rt === 'fetch') {
      void pullBody(tabId, data.requestId, item)
    }
  }
  if (method === 'Network.loadingFailed' && data.requestId) {
    const owner = requestOwners.get(data.requestId)
    if (!owner || owner.tabId !== tabId) return
    const item = owner.item
    item.errorText = data.errorText ?? ''
    item.canceled = Boolean(data.canceled)
    emit('net.failed', {
      env,
      tabId,
      payload: { reqId: item.id, url: item.url, error: data.errorText ?? '', canceled: Boolean(data.canceled) }
    })
  }
}

export type MockRule = {
  urlContains: string
  status?: number
  body?: string
  headers?: Record<string, string>
}

const mockRules = new Map<string, MockRule[]>()

export async function netMock(tabId: string, rules: MockRule[]): Promise<void> {
  const found = findTab(tabId)
  if (!found?.tab.view) throw new Error(mt('main.err.noTab', { id: tabId }))
  const wc = found.tab.view.webContents
  const alreadyMocking = mockRules.has(tabId)
  const dbg = alreadyMocking ? wc.debugger : holdDebugger(wc)
  if (!dbg.isAttached()) holdDebugger(wc)
  try {
    await dbg.sendCommand('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
  } catch (error) {
    if (!alreadyMocking) releaseDebugger(wc)
    throw error
  }
  mockListeners.get(tabId)?.()
  mockListeners.set(tabId, onDebuggerMessage(wc, (method, params) => {
    if (method !== 'Fetch.requestPaused') return
    void onPaused(tabId, wc, params as { requestId: string; request?: { url?: string } })
  }))
  mockRules.set(tabId, rules)
}

export async function netMockOff(tabId: string): Promise<void> {
  const hadMock = mockRules.delete(tabId)
  mockListeners.get(tabId)?.()
  mockListeners.delete(tabId)
  if (!hadMock) return
  const found = findTab(tabId)
  const wc = found?.tab.view?.webContents
  if (!wc || wc.isDestroyed()) return
  if (wc.debugger.isAttached()) {
    try {
      await wc.debugger.sendCommand('Fetch.disable')
    } catch {
      /* 调试器已断开 */
    }
  }
  releaseDebugger(wc)
}

async function onPaused(tabId: string, wc: Electron.WebContents, params: { requestId: string; request?: { url?: string } }): Promise<void> {
  const url = params.request?.url ?? ''
  const rule = (mockRules.get(tabId) ?? []).find((item) => url.includes(item.urlContains))
  try {
    if (rule) {
      await wc.debugger.sendCommand('Fetch.fulfillRequest', {
        requestId: params.requestId,
        responseCode: rule.status ?? 200,
        responseHeaders: Object.entries({ 'content-type': 'application/json; charset=utf-8', ...(rule.headers ?? {}) }).map(([name, value]) => ({ name, value })),
        body: Buffer.from(rule.body ?? '{}', 'utf8').toString('base64')
      })
    } else {
      await wc.debugger.sendCommand('Fetch.continueRequest', { requestId: params.requestId })
    }
  } catch {
    // 请求已经被 Fetch 域暂停：fulfill / continue 任一步失败都必须让它落地，
    // CDP 不会超时自动放行，否则页面会一直卡在 loading。
    await wc.debugger.sendCommand('Fetch.continueRequest', { requestId: params.requestId }).catch(() => undefined)
  }
}

async function pullBody(tabId: string, requestId: string, item: Capture): Promise<void> {
  const found = findTab(tabId)
  const wc = found?.tab.view?.webContents
  if (!wc?.debugger.isAttached()) return
  try {
    const body = (await wc.debugger.sendCommand('Network.getResponseBody', { requestId })) as {
      body: string
      base64Encoded: boolean
    }
    const text = body.base64Encoded ? Buffer.from(body.body, 'base64').toString('utf8') : body.body
    if (text.length <= 1024 * 1024) {
      item.body = text
      trimCaptures(tabId)
    }
  } catch {
    /* body evicted */
  }
}
