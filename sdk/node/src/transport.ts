import { existsSync, readFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { InstallError, TransportError, ToolError, type ToolPayload } from './errors.js'
import { mcpFile, sockFile } from './paths.js'
import { APP_VERSION } from './version.js'

/**
 * 传输端点支持两种模式：
 * 1. 本地快速通道：`{ sock }`（Unix Domain Socket 或 Windows Named Pipe，免 Token）
 * 2. 远程 / HTTP 通道：`{ api, token, url? }`（走 HTTP/HTTPS `/api/*` + Bearer Token）
 */
export type Endpoint = {
  sock?: string
  url?: string
  api?: string
  token?: string
}

export type ImagePart = { mimeType: string; data: Buffer }

export type CallResult = {
  data: ToolPayload
  /** 截图类工具才有：App 把图片放在同级的 `image` 字段里。 */
  image?: ImagePart
}

export type EventRecord = {
  seq: number
  type: string
  at: number
  env?: string
  tabId?: string
  payload: Record<string, unknown>
}

export type EventWaitOptions = {
  since?: number
  types?: string[]
  env?: string
  tabId?: string
  /** 最多挂起多少秒，默认 25，上限 25 */
  wait?: number
  limit?: number
  /** 取消这次长轮询；`page.on()` 的 off() 就靠它立刻收手 */
  signal?: AbortSignal
}

export type EventWaitResult = {
  epoch: string
  seq: number
  events: EventRecord[]
  more?: boolean
  timeout?: boolean
  reset?: boolean
  busy?: boolean
}

export function localEndpoint(sock = sockFile()): Endpoint {
  return { sock }
}

export function remoteEndpoint(api: string, token: string): Endpoint {
  const cleanApi = api.trim().replace(/\/+$/, '')
  const cleanToken = token.trim()
  if (!cleanApi || !cleanToken) {
    throw new TransportError('远程调用需要同时提供 api 地址和 token')
  }
  return { api: cleanApi, token: cleanToken }
}

/**
 * 读取 App 写下的 mcp.json（保留用于显式读取文件或测试兼容；默认连接直接走 sockFile()）。
 */
export function readEndpoint(file = mcpFile()): Endpoint {
  if (!existsSync(file)) {
    throw new TransportError(`没找到 ${file}。要么 BrowserPilot 没启动过，要么 MCP 在设置里被关掉了。`)
  }
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new TransportError(`${file} 不是合法的 JSON`, { cause: error })
  }
  const saved = raw as { url?: string; api?: string; token?: string }
  if (!saved.token) throw new TransportError(`${file} 里缺 token`)
  if (!saved.api) {
    throw new InstallError(
      `本机装的 BrowserPilot 太旧，没有 /api（对应 SDK v${APP_VERSION}）。请升级，或用 BROWSERPILOT_EXE 指定新版本。`
    )
  }
  return { url: saved.url ?? '', api: saved.api.replace(/\/+$/, ''), token: saved.token }
}

const DEFAULT_TIMEOUT_SECONDS = 120
const MAX_RESPONSE_BYTES = 32 * 1024 * 1024

type RawResponse = { status: number; text: string }

export class Transport {
  readonly endpoint: Endpoint
  /** 单次调用默认超时，秒 */
  timeout: number
  private closed = false

  constructor(endpoint: Endpoint, options: { timeout?: number } = {}) {
    this.endpoint = {
      ...endpoint,
      ...(endpoint.api ? { api: endpoint.api.replace(/\/+$/, '') } : {}),
      ...(endpoint.sock ? { sock: endpoint.sock.trim() } : {})
    }
    this.timeout = options.timeout ?? DEFAULT_TIMEOUT_SECONDS
  }

  get label(): string {
    return this.endpoint.sock || this.endpoint.api || this.endpoint.url || 'unknown'
  }

  /** 探活：能列出工具就算活着。 */
  async ping(timeoutSeconds = 2): Promise<boolean> {
    try {
      await this.request('GET', '/tools', timeoutSeconds)
      return true
    } catch {
      return false
    }
  }

  async tools(): Promise<Array<{ name: string; description: string; inputSchema: unknown; group?: string }>> {
    const raw = await this.request('GET', '/tools', 10)
    const payload = JSON.parse(raw.text || '{}') as {
      tools?: Array<{ name: string; description: string; inputSchema: unknown }>
    }
    return payload.tools ?? []
  }

  async call(name: string, args: Record<string, unknown> = {}, options: { timeout?: number } = {}): Promise<CallResult> {
    const raw = await this.request('POST', '/call', options.timeout ?? this.timeout, { tool: name, args })
    let payload: ToolPayload
    try {
      payload = JSON.parse(raw.text) as ToolPayload
    } catch (error) {
      throw new TransportError(`${name} 返回的不是 JSON：${raw.text.slice(0, 200)}`, { cause: error })
    }
    if (payload.ok === false) throw new ToolError(name, payload)
    const { image, ...rest } = payload as ToolPayload & { image?: { mimeType?: string; data?: string } }
    const picture =
      image?.data && image.mimeType ? { mimeType: image.mimeType, data: Buffer.from(image.data, 'base64') } : undefined
    return { data: rest as ToolPayload, image: picture }
  }

  /** 长轮询取事件。`since` 是上次结果里的 seq；`wait` 是最多挂起多少秒。 */
  async events(options: EventWaitOptions = {}): Promise<EventWaitResult> {
    const wait = Math.max(0, Math.min(25, options.wait ?? 25))
    const body: Record<string, unknown> = { wait: Math.round(wait * 1000) }
    if (options.since !== undefined) body.since = options.since
    if (options.types?.length) body.types = options.types
    if (options.env) body.env = options.env
    if (options.tabId) body.tabId = options.tabId
    if (options.limit !== undefined) body.limit = options.limit
    const raw = await this.request('POST', '/events', wait + 10, body, options.signal)
    return JSON.parse(raw.text || '{}') as EventWaitResult
  }

  async close(): Promise<void> {
    this.closed = true
  }

  private async request(
    method: 'GET' | 'POST',
    path: string,
    timeoutSeconds: number,
    body?: unknown,
    signal?: AbortSignal
  ): Promise<RawResponse> {
    if (this.closed) throw new TransportError('连接已经关了')
    if (signal?.aborted) throw new TransportError('已取消')
    if (this.endpoint.sock) {
      return this.requestSocket(this.endpoint.sock, method, path, timeoutSeconds, body, signal)
    }
    if (!this.endpoint.api || !this.endpoint.token) {
      throw new TransportError('端点缺少 sock 或 api + token')
    }
    return this.requestHttp(this.endpoint.api, this.endpoint.token, method, path, timeoutSeconds, body, signal)
  }

  private requestSocket(
    socketPath: string,
    method: 'GET' | 'POST',
    path: string,
    timeoutSeconds: number,
    body?: unknown,
    signal?: AbortSignal
  ): Promise<RawResponse> {
    return new Promise((resolve, reject) => {
      let settled = false
      const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body), 'utf8')
      const headers: Record<string, string | number> = { Connection: 'close' }
      if (payload) {
        headers['Content-Type'] = 'application/json'
        headers['Content-Length'] = payload.byteLength
      }
      const finish = (fn: () => void): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        fn()
      }
      const req = httpRequest(
        {
          socketPath,
          path: `/api${path}`,
          method,
          headers
        },
        (res) => {
          const chunks: Buffer[] = []
          let total = 0
          res.on('data', (chunk: Buffer) => {
            total += chunk.length
            if (total <= MAX_RESPONSE_BYTES) chunks.push(chunk)
          })
          res.on('end', () => {
            const text = Buffer.concat(chunks, Math.min(total, MAX_RESPONSE_BYTES)).toString('utf8')
            const status = res.statusCode ?? 0
            if (status === 403) return finish(() => reject(new TransportError('被 Origin 校验挡下了')))
            if (status < 200 || status >= 300) {
              return finish(() => reject(new TransportError(`HTTP ${status} ${text.slice(0, 200)}`)))
            }
            finish(() => resolve({ status, text }))
          })
          res.on('error', (error) => {
            finish(() => reject(new TransportError(`连不上本地通道 ${socketPath}`, { cause: error })))
          })
        }
      )
      const onAbort = (): void => {
        req.destroy()
        finish(() => reject(new TransportError('已取消')))
      }
      const timer = setTimeout(() => {
        req.destroy()
        finish(() => reject(new TransportError(`等了 ${timeoutSeconds}s 没回应`)))
      }, timeoutSeconds * 1000)
      signal?.addEventListener('abort', onAbort, { once: true })
      req.on('error', (error) => {
        if (signal?.aborted) return finish(() => reject(new TransportError('已取消')))
        finish(() => reject(new TransportError(`连不上本地通道 ${socketPath}`, { cause: error })))
      })
      if (payload) req.write(payload)
      req.end()
    })
  }

  private async requestHttp(
    apiBase: string,
    token: string,
    method: 'GET' | 'POST',
    path: string,
    timeoutSeconds: number,
    body?: unknown,
    signal?: AbortSignal
  ): Promise<RawResponse> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutSeconds * 1000)
    const onAbort = () => controller.abort()
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      const init: RequestInit = {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
        },
        signal: controller.signal
      }
      if (body !== undefined) init.body = JSON.stringify(body)
      const response = await fetch(`${apiBase}${path}`, init)
      const text = await response.text().catch(() => '')
      if (response.status === 401) throw new TransportError('token 不对，请检查传入的 token')
      if (response.status === 403) throw new TransportError('被 Origin 校验挡下了')
      if (!response.ok) {
        throw new TransportError(`HTTP ${response.status} ${text.slice(0, 200)}`)
      }
      return { status: response.status, text }
    } catch (error) {
      if (error instanceof TransportError) throw error
      if (signal?.aborted) throw new TransportError('已取消')
      if ((error as Error).name === 'AbortError') throw new TransportError(`等了 ${timeoutSeconds}s 没回应`)
      throw new TransportError(`连不上 ${apiBase}${path}`, { cause: error })
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  }
}
