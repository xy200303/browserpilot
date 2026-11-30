import { createServer, type IncomingMessage, type ServerResponse } from 'http'
import { createHash, randomBytes, timingSafeEqual } from 'crypto'
import { app } from 'electron'
import { chmodSync, existsSync, mkdirSync, readFileSync, unlinkSync } from 'fs'
import { writeJsonAtomic } from './json-file'
import { dirname, join } from 'path'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { storage } from './store'
import { advertisedToolMeta, callTool, listToolMeta, toolTimeoutFor } from './tool-catalog'
import { waitEvents } from './events'
import { mt } from '../i18n'

let httpServer: ReturnType<typeof createServer> | null = null
let ipcServer: ReturnType<typeof createServer> | null = null
let ipcListeningPath: string | null = null
let token = randomBytes(24).toString('hex')

function endpointFile(): string {
  return join(storage.userData(), 'mcp.json')
}

export function ipcSocketPath(userDataDir = storage.userData()): string {
  const override = process.env.BROWSERPILOT_SOCK?.trim()
  if (override) return override
  const norm = userDataDir.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
  const hash = createHash('sha256').update(norm).digest('hex').slice(0, 12)
  if (process.platform === 'win32') {
    return `\\\\.\\pipe\\browserpilot-${hash}`
  }
  const candidate = join(userDataDir, 'browserpilot.sock')
  if (Buffer.byteLength(candidate, 'utf8') >= 100) {
    return `/tmp/browserpilot-${hash}.sock`
  }
  return candidate
}

export function mcpConnectInfo(): { url: string; api: string; sock: string; token: string; file: string; port: number } {
  const file = endpointFile()
  const sock = ipcSocketPath()
  let url = `http://127.0.0.1:${storage.settings.port}/mcp`
  let api = `http://127.0.0.1:${storage.settings.port}/api`
  let current = token
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { url?: string; api?: string; token?: string }
    if (saved.url) url = saved.url
    if (saved.api) api = saved.api
    if (saved.token) current = saved.token
  } catch {
    /* 还没起过服务，用内存里的 */
  }
  return { url, api, sock, token: current, file, port: storage.settings.port }
}

function headerOf(req: IncomingMessage, name: string): string | undefined {
  const raw = req.headers[name]
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

const MAX_BODY_BYTES = 16 * 1024 * 1024

class PayloadTooLargeError extends Error {}

/**
 * 读请求体。必须带超时与字节上限：客户端发一半断开时 `end` 永远不会来，
 * 超大请求体也不能把主进程内存撑爆。
 */
function readBody(req: IncomingMessage, timeoutMs = 15_000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let bytes = 0
    let settled = false
    const finish = (fn: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      req.off('data', onData)
      req.off('end', onEnd)
      req.off('error', onError)
      fn()
    }
    const timer = setTimeout(() => finish(() => reject(new Error('request body timeout'))), timeoutMs)
    const onData = (chunk: Buffer): void => {
      bytes += chunk.length
      if (bytes > MAX_BODY_BYTES) {
        finish(() => reject(new PayloadTooLargeError('request body too large')))
        req.destroy()
        return
      }
      chunks.push(chunk)
    }
    const onEnd = (): void => {
      const text = Buffer.concat(chunks, bytes).toString('utf8')
      if (!text) return finish(() => resolve(undefined))
      try {
        const parsed = JSON.parse(text) as unknown
        finish(() => resolve(parsed))
      } catch (error) {
        finish(() => reject(error))
      }
    }
    const onError = (error: unknown): void => finish(() => reject(error))
    req.on('data', onData)
    req.on('end', onEnd)
    req.on('error', onError)
  })
}

function buildMcp(): Server {
  const server = new Server({ name: 'browserpilot', version: app.getVersion() }, { capabilities: { tools: {} } })
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: advertisedToolMeta(storage.settings.toolMode) }))
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const result = await callTool(request.params.name, request.params.arguments)
    const { image, ...rest } = result as typeof result & {
      image?: { mimeType?: string; data?: string }
    }
    const content: Array<
      { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }
    > = [{ type: 'text', text: JSON.stringify(rest) }]
    if (image?.data && image.mimeType) {
      content.push({ type: 'image', data: image.data, mimeType: image.mimeType })
    }
    return { content }
  })
  return server
}

async function ensureIpcServer(): Promise<void> {
  if (ipcServer) return
  const sock = ipcSocketPath()
  if (process.platform !== 'win32') {
    mkdirSync(dirname(sock), { recursive: true })
    if (existsSync(sock)) {
      try {
        unlinkSync(sock)
      } catch {
        /* 清理残留 sock 失败交给 listen 报错 */
      }
    }
  }
  const srv = createServer(async (req, res) => {
    try {
      await handleIpc(req, res)
    } catch (error) {
      reply(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
    }
  })
  await new Promise<void>((resolve, reject) => {
    srv.once('error', reject)
    srv.listen(sock, () => resolve())
  })
  if (process.platform !== 'win32') {
    try {
      chmodSync(sock, 0o600)
    } catch {
      /* 文件系统不支持权限时忽略 */
    }
  }
  ipcServer = srv
  ipcListeningPath = sock
}

export async function stopIpc(): Promise<void> {
  const srv = ipcServer
  const sock = ipcListeningPath
  ipcServer = null
  ipcListeningPath = null
  if (srv) {
    srv.closeAllConnections?.()
    await new Promise<void>((resolve) => srv.close(() => resolve()))
  }
  if (sock && process.platform !== 'win32' && existsSync(sock)) {
    try {
      unlinkSync(sock)
    } catch {
      /* 退出清理忽略 */
    }
  }
}

export async function startMcp(): Promise<void> {
  // 本机 IPC Socket 始终常驻开启（供本机 CLI 与 SDK 零配置高速调用，不受 TCP MCP 开关影响）
  await ensureIpcServer().catch((error) => console.error('[ipc-sock]', error))
  await stopMcp()
  if (!storage.settings.mcpEnabled) return
  const existing = existsSync(endpointFile()) ? JSON.parse(readFileSync(endpointFile(), 'utf8')) as { token?: string } : {}
  if (existing.token) token = existing.token
  const port = storage.settings.port
  const host = process.env.BROWSERPILOT_HOST?.trim() || '127.0.0.1'
  httpServer = createServer(async (req, res) => {
    try {
      await handleHttp(req, res)
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }))
    }
  })
  await new Promise<void>((resolve, reject) => {
    httpServer!.once('error', reject)
    httpServer!.listen(port, host, () => resolve())
  })
  const advertisedHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host
  writeJsonAtomic(endpointFile(), {
    url: `http://${advertisedHost}:${port}/mcp`,
    api: `http://${advertisedHost}:${port}/api`,
    token
  })
  if (process.platform !== 'win32') {
    try {
      chmodSync(endpointFile(), 0o600)
    } catch {
      /* 文件系统不支持权限时忽略 */
    }
  }
}

export async function stopMcp(): Promise<void> {
  if (!httpServer) return
  const srv = httpServer
  httpServer = null
  srv.closeAllConnections?.()
  await new Promise<void>((resolve) => srv.close(() => resolve()))
}

/** 程序面路径前缀。`/mcp` 严格专供 MCP 协议；`/api/*` 供本地 Socket 与带 Token 的远程 SDK/CLI 调用。 */
const API_PREFIX = '/api'

/**
 * 浏览器和恶意网页发起的跨域请求会携带 Origin 头；命令行/SDK/MCP 客户端不带。
 */
function originAllowed(origin: string | undefined): boolean {
  if (!origin) return true
  return /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(origin)
}

function tokenMatches(header: string | undefined): boolean {
  if (!header) return false
  const expected = createHash('sha256').update(`Bearer ${token}`).digest()
  const actual = createHash('sha256').update(header).digest()
  return timingSafeEqual(expected, actual)
}

function reply(res: ServerResponse, status: number, payload?: unknown): void {
  if (res.writableEnded || res.destroyed) return
  if (payload === undefined) {
    res.writeHead(status)
    res.end()
    return
  }
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(payload))
}

/** 本地 Socket 入口：由操作系统当前用户权限隔离，仅暴露 `/api/*`，不暴露 `/mcp`。 */
async function handleIpc(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.headers.origin) {
    reply(res, 403)
    return
  }
  const url = new URL(req.url ?? '/', 'http://browserpilot.local')
  if (url.pathname === `${API_PREFIX}/tools`) return handleApiTools(req, res)
  if (url.pathname === `${API_PREFIX}/call`) return handleApiCall(req, res)
  if (url.pathname === `${API_PREFIX}/events`) return handleApiEvents(req, res)
  reply(res, 404)
}

/** TCP HTTP 入口：强制校验 Bearer Token；`/mcp` 供 MCP 客户端，`/api/*` 供远程 SDK / CLI。 */
async function handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')

  if (!originAllowed(req.headers.origin)) {
    reply(res, 403)
    return
  }
  if (!tokenMatches(req.headers.authorization)) {
    res.writeHead(401)
    res.end('unauthorized')
    return
  }

  if (url.pathname === '/mcp') return handleMcp(req, res)
  if (url.pathname === `${API_PREFIX}/tools`) return handleApiTools(req, res)
  if (url.pathname === `${API_PREFIX}/call`) return handleApiCall(req, res)
  if (url.pathname === `${API_PREFIX}/events`) return handleApiEvents(req, res)

  reply(res, 404)
}

/** MCP 端点只接 POST。GET/DELETE 一律 405：不提供 SSE 流，也别让客户端把它当流解析。 */
/**
 * 我们实现的协议版本（都是 legacy 时代，靠 initialize 握手）。
 * 2026-07-28 要求 `server/discover` 和 `subscriptions/listen`，还没实现，
 * 所以它出现在列表外——现代客户端会收到 -32022，然后按 supported 退回 2025-11-25。
 */
const SUPPORTED_PROTOCOL_VERSIONS = ['2024-10-07', '2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25']

/** 认得的方法。表外的走 404 + -32601，而不是 200 里塞一个错误。 */
const KNOWN_METHODS = new Set([
  'initialize',
  'ping',
  'tools/list',
  'tools/call',
  'resources/list',
  'resources/read',
  'resources/templates/list',
  'prompts/list',
  'prompts/get',
  'notifications/initialized',
  'notifications/cancelled',
  'notifications/progress'
])

type EnvelopeIssue = { status: number; payload: unknown }

function rpcError(id: unknown, code: number, message: string, data?: unknown): unknown {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data === undefined ? {} : { data }) } }
}

function firstId(body: unknown): unknown {
  const messages = Array.isArray(body) ? body : [body]
  for (const raw of messages) {
    const id = (raw as { id?: unknown } | null)?.id
    if (id !== undefined) return id
  }
  return null
}

/**
 * 2026-07-28 的请求头约定，外加"未知方法返回 404"。
 * 三个头都是可选的：legacy 客户端一个都不发，不能因此拒绝它们。
 */
function envelopeIssue(req: IncomingMessage, body: unknown): EnvelopeIssue | undefined {
  const version = headerOf(req, 'mcp-protocol-version')
  if (version && !SUPPORTED_PROTOCOL_VERSIONS.includes(version)) {
    return {
      status: 400,
      payload: rpcError(firstId(body), -32022, 'Unsupported protocol version', {
        supported: SUPPORTED_PROTOCOL_VERSIONS,
        requested: version
      })
    }
  }
  const declaredMethod = headerOf(req, 'mcp-method')
  const declaredName = headerOf(req, 'mcp-name')
  const messages = Array.isArray(body) ? body : [body]
  for (const raw of messages) {
    if (!raw || typeof raw !== 'object') continue
    const message = raw as { id?: unknown; method?: unknown; params?: { name?: unknown } }
    const id = message.id ?? null
    if (declaredMethod && typeof message.method === 'string' && declaredMethod !== message.method) {
      return {
        status: 400,
        payload: rpcError(id, -32020, 'Header mismatch: Mcp-Method does not match the body', {
          header: declaredMethod,
          body: message.method
        })
      }
    }
    if (declaredName && message.params && typeof message.params.name === 'string' && declaredName !== message.params.name) {
      return {
        status: 400,
        payload: rpcError(id, -32020, 'Header mismatch: Mcp-Name does not match the body', {
          header: declaredName,
          body: message.params.name
        })
      }
    }
    if (typeof message.method === 'string' && !KNOWN_METHODS.has(message.method)) {
      return { status: 404, payload: rpcError(id, -32601, `Method not found: ${message.method}`) }
    }
  }
  return undefined
}

async function handleMcp(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' })
    res.end()
    return
  }
  let body: unknown
  try {
    body = await readBody(req)
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      reply(res, 413, rpcError(null, -32600, 'Payload too large'))
      return
    }
    reply(res, 400, rpcError(null, -32700, 'Parse error'))
    return
  }
  const issue = envelopeIssue(req, body)
  if (issue) {
    reply(res, issue.status, issue.payload)
    return
  }
  const server = buildMcp()
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
  res.on('close', () => {
    void transport.close()
    void server.close()
  })
  await server.connect(transport)
  await transport.handleRequest(req, res, body)
}

/**
 * 长轮询取事件：有就立刻返回，没有就挂到 `wait` 毫秒（默认 25 秒，上限 25 秒）。
 * `seq` 是客户端的位置；不传表示只看新事件。客户端提前断开时立即释放等待槽位。
 */
async function handleApiEvents(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' })
    res.end()
    return
  }
  let body: unknown
  try {
    body = await readBody(req)
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      reply(res, 413, { ok: false, code: 'payload_too_large', error: 'body exceeds size limit' })
      return
    }
    reply(res, 400, { ok: false, code: 'bad_request', error: 'body is not valid JSON' })
    return
  }
  if (body !== undefined && (body === null || typeof body !== 'object' || Array.isArray(body))) {
    reply(res, 400, { ok: false, code: 'bad_request', error: 'body must be an object' })
    return
  }
  const input = (body ?? {}) as {
    since?: unknown
    wait?: unknown
    limit?: unknown
    types?: unknown
    env?: unknown
    tabId?: unknown
  }
  const since = Number(input.since)
  const limit = Number(input.limit)
  const wait = Number(input.wait)
  const abort = new AbortController()
  const onClose = (): void => abort.abort()
  res.once('close', onClose)
  try {
    const result = await waitEvents({
      since: Number.isFinite(since) ? since : undefined,
      types: Array.isArray(input.types) ? input.types.map((item) => String(item)) : undefined,
      env: typeof input.env === 'string' && input.env ? input.env : undefined,
      tabId: typeof input.tabId === 'string' && input.tabId ? input.tabId : undefined,
      limit: Number.isFinite(limit) ? limit : undefined,
      timeoutMs: Number.isFinite(wait) ? Math.max(0, wait) : 25_000,
      signal: abort.signal
    })
    if (!abort.signal.aborted) reply(res, 200, result)
  } finally {
    res.off('close', onClose)
  }
}

/** 全量工具目录。`tools/list` 在 toolMode=search 下只有核心工具，这里不受影响。 */
function handleApiTools(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET' })
    res.end()
    return
  }
  reply(res, 200, { version: app.getVersion(), tools: listToolMeta() })
}

/**
 * 单个工具调用。返回工具载荷本身（不再包成 content part），图片放同级 `image` 字段。
 * 解析成功且鉴权通过之后一律 200，成败看 `ok`。
 */
async function handleApiCall(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' })
    res.end()
    return
  }
  let body: unknown
  try {
    body = await readBody(req)
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      reply(res, 413, { ok: false, code: 'payload_too_large', error: 'body exceeds size limit' })
      return
    }
    reply(res, 400, { ok: false, code: 'bad_request', error: 'body is not valid JSON' })
    return
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    reply(res, 400, { ok: false, code: 'bad_request', error: 'body must be an object' })
    return
  }
  const { tool, args } = body as { tool?: unknown; args?: unknown }
  if (typeof tool !== 'string' || !tool.trim()) {
    reply(res, 400, { ok: false, code: 'bad_request', error: 'tool is required' })
    return
  }
  if (args !== undefined && (!args || typeof args !== 'object' || Array.isArray(args))) {
    reply(res, 400, { ok: false, code: 'bad_request', error: 'args must be an object' })
    return
  }
  // 外层硬超时按工具自身上限再留 15 秒余量，且正常结束必须清掉定时器防泄漏
  const hardTimeoutMs = toolTimeoutFor(tool) + 15_000
  const started = Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const result = await Promise.race([
      callTool(tool, args ?? {}),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(mt('main.tc.toolTimeout', { name: tool, seconds: Math.round(hardTimeoutMs / 1000) }))),
          hardTimeoutMs
        )
        timer.unref?.()
      })
    ])
    const elapsed = Date.now() - started
    if (elapsed > 30_000) console.warn('[api] slow tool', tool, `${Math.round(elapsed / 1000)}s`)
    const { image, ...rest } = result as typeof result & {
      image?: { mimeType?: string; data?: string }
    }
    reply(res, 200, image?.data && image.mimeType ? { ...rest, image } : rest)
  } catch (error) {
    reply(res, 500, { ok: false, code: 'internal', error: error instanceof Error ? error.message : String(error) })
  } finally {
    if (timer) clearTimeout(timer)
  }
}