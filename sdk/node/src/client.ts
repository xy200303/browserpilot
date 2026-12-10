import { spawn } from 'node:child_process'
import { BrowserPilotError, InstallError, NotFoundError, TransportError } from './errors.js'
import { ensureApp, locateApp, type DownloadProgress } from './install.js'
import { Locator } from './locator.js'
import { addCookies, clearCookies, listCookies, type CookieCall } from './cookies.js'
import { Page } from './page.js'
import { mcpFile } from './paths.js'
import {
  Transport,
  readEndpoint,
  remoteEndpoint,
  type Endpoint,
  type CallResult,
  type EventRecord,
  type EventWaitOptions
} from './transport.js'
import { Bookmarks, Downloads, Environments, Groups, History, Net, Network, Plugins, Sessions, Settings, Tabs } from './api.js'
import { APP_VERSION, SDK_VERSION } from './version.js'

export const DEFAULT_ENV = 'env-default'

export type LaunchOptions = {
  /** 用哪套环境。默认 env-default，登录态就在里面。 */
  env?: string
  /** true 时把窗口切成无头（窗口仍然存在，只是不显示）。 */
  headless?: boolean
  /** 等 App 起来的秒数，默认 60。第一次下载不占这个时间。 */
  timeout?: number
  /** 显式指定 App 可执行文件。 */
  exe?: string
  /** 指定要装的 App 版本，默认跟 SDK 同号。 */
  version?: string
  /** 远程调用模式：传入远端 `/api` 地址，配合 `token` 使用。也可由环境变量 `BROWSERPILOT_API` 提供。 */
  api?: string
  /** 远程调用模式：传入远端 Bearer Token。也可由环境变量 `BROWSERPILOT_TOKEN` 提供。 */
  token?: string
  /** 直接连一个已知端点对象，跳过发现流程。 */
  endpoint?: Endpoint
  /** 只找不下载。 */
  offline?: boolean
  /** 已装的版本和 SDK 不一致时报错而不是警告。 */
  strictVersion?: boolean
  onDownload?: (progress: DownloadProgress) => void
  log?: (message: string) => void
}

export type ConnectOptions = {
  api?: string
  token?: string
  endpoint?: Endpoint
  timeout?: number
  log?: (message: string) => void
}

type Owned = {
  exe: string
  source: string
  /** SDK 自己开的窗口，close() 时收拾这些。 */
  envs: Set<string>
}

export class Environment {
  readonly id: string
  private readonly client: BrowserPilot

  constructor(client: BrowserPilot, id: string) {
    this.client = client
    this.id = id
  }

  /** 打开这套环境的窗口。已经开着就按这次的显示方式切换。 */
  async open(options: { headless?: boolean } = {}): Promise<void> {
    await this.client.call('env_open', { env: this.id, ...options })
  }

  /** 关窗但保留登录态。 */
  async close(): Promise<void> {
    await this.client.call('env_close', { env: this.id })
  }

  async newPage(options: { url?: string } = {}): Promise<Page> {
    const data = await this.client.call('tab_open', { env: this.id, url: options.url ?? '' })
    return new Page(this.client.transport, String(data.tabId), this.id)
  }

  async pages(): Promise<Page[]> {
    const data = await this.client.call('tab_list', {})
    const tabs = (data.tabs as Array<{ id: string; envId: string }> | undefined) ?? []
    return tabs
      .filter((tab) => tab.envId === this.id)
      .map((tab) => new Page(this.client.transport, tab.id, this.id))
  }
}

export class BrowserPilot {
  readonly transport: Transport
  readonly envId: string
  readonly sdkVersion = SDK_VERSION
  /** 只有 SDK 自己装的那份才知道版本；连别人实例时是 undefined。 */
  readonly appVersion?: string
  // 按用途分组的工具入口，见 api.ts
  readonly envs: Environments
  readonly tabs: Tabs
  readonly groups: Groups
  readonly settings: Settings
  readonly plugin: Plugins
  readonly plugins: Plugins
  readonly net: Net
  readonly history: History
  readonly bookmarks: Bookmarks
  readonly downloads: Downloads
  readonly network: Network
  readonly sessions: Sessions
  private readonly owned?: Owned

  constructor(transport: Transport, options: { envId?: string; appVersion?: string; owned?: Owned } = {}) {
    this.transport = transport
    this.envId = options.envId ?? DEFAULT_ENV
    this.appVersion = options.appVersion
    this.owned = options.owned
    // 按用途分组的工具入口，见 api.ts；等价于直接 bp.call('env_list', ...)
    this.envs = new Environments(this)
    this.tabs = new Tabs(this)
    this.groups = new Groups(this)
    this.settings = new Settings(this)
    this.plugin = new Plugins(this)
    this.plugins = this.plugin
    this.net = new Net(this)
    this.history = new History(this)
    this.bookmarks = new Bookmarks(this)
    this.downloads = new Downloads(this)
    this.network = new Network(this)
    this.sessions = new Sessions(this)
  }

  /** 原始工具调用。SDK 没封装的工具都从这里走。 */
  async call(name: string, args: Record<string, unknown> = {}, options: { timeout?: number } = {}): Promise<Record<string, unknown>> {
    const result: CallResult = await this.transport.call(name, args, options)
    return result.data
  }

  async newPage(options: { url?: string; env?: string } = {}): Promise<Page> {
    const env = options.env ?? this.envId
    if (this.owned) this.owned.envs.add(env)
    const data = await this.call('tab_open', { env, url: options.url ?? '' })
    return new Page(this.transport, String(data.tabId), env)
  }

  async pages(): Promise<Page[]> {
    const data = await this.call('tab_list', {})
    const tabs = (data.tabs as Array<{ id: string; envId: string }> | undefined) ?? []
    return tabs.map((tab) => new Page(this.transport, tab.id, tab.envId))
  }

  async environments(): Promise<Array<{ id: string; name: string; remark: string; windowOpen: boolean; headless: boolean }>> {
    const data = await this.call('env_list', {})
    return (data.envs as Array<{ id: string; name: string; remark: string; windowOpen: boolean; headless: boolean }>) ?? []
  }

  environment(id: string): Environment {
    return new Environment(this, id)
  }

  /** 按标签 id 绑定一个 Page：bp.tab('tab-xxx').locator(...) 不会串到别的页。 */
  async tab(tabId: string): Promise<Page> {
    const data = await this.call('tab_list', {})
    const tabs = (data.tabs as Array<{ id: string; envId: string }> | undefined) ?? []
    const found = tabs.find((tab) => tab.id === tabId)
    if (!found) {
      const known = tabs.map((tab) => tab.id).join('、') || '没有打开的标签'
      throw new NotFoundError(`标签 ${tabId} 不在了；现有标签：${known}`)
    }
    return new Page(this.transport, tabId, found.envId)
  }

  /**
   * 这套环境里的定位器工厂，等价于先 newPage 再取。
   * @deprecated 多标签时「第一页」可能是别人的页面，改用 `bp.tab(id).locator(...)`。
   */
  async locator(selector: string): Promise<Locator> {
    const pages = await this.pages()
    const page = pages[0]
    if (!page) throw new BrowserPilotError('没有打开的页面，先 newPage()')
    console.warn('bp.locator() 作用在「第一个标签页」上，多标签时会串页；请改用 bp.tab(id).locator(...)')
    return page.locator(selector)
  }

  // ---------- cookie ----------

  /** 导出这套环境的 cookie（可以直接 JSON.stringify 存起来，以后 addCookies 注回去）。 */
  async cookies(options: { env?: string; domain?: string } = {}): Promise<Array<Record<string, unknown>>> {
    // 不传 env 时用连接时的环境，别让 App 默认落到 env-default。
    return listCookies(this.cookieCall, { ...options, env: options.env ?? this.envId })
  }

  /** 注入 cookie。传一条对象或一个数组，返回写进去的条数。 */
  async addCookies(
    cookies: Array<Record<string, unknown>> | Record<string, unknown>,
    options: { env?: string } = {}
  ): Promise<number> {
    return addCookies(this.cookieCall, cookies, { ...options, env: options.env ?? this.envId })
  }

  async clearCookies(
    options: { name?: string; domain?: string; url?: string; all?: boolean; env?: string } = {}
  ): Promise<void> {
    await clearCookies(this.cookieCall, { ...options, env: options.env ?? this.envId })
  }

  // ---------- 剪贴板 ----------

  /** 读系统剪贴板文本。 */
  async clipboardRead(): Promise<string> {
    const data = await this.call('clipboard_read', {})
    return String(data.text ?? '')
  }

  /** 写系统剪贴板；中文走剪贴板比逐键输入稳。 */
  clipboardWrite(text: string): Promise<Record<string, unknown>> {
    return this.call('clipboard_write', { text })
  }

  // ---------- 权限与密码 ----------

  /** 这套环境记住的站点权限（摄像头、麦克风、通知、定位等）。 */
  async permissions(env?: string): Promise<Array<Record<string, unknown>>> {
    const data = await this.call('permission_list', { env: env ?? this.envId })
    return ((data.permissions ?? data.list ?? []) as Array<Record<string, unknown>>)
  }

  /** 已保存的登录（只有站点和账号，永远不含密码）。 */
  async passwords(env?: string): Promise<Array<Record<string, unknown>>> {
    const data = await this.call('password_list', { env: env ?? this.envId })
    return ((data.passwords ?? data.list ?? []) as Array<Record<string, unknown>>)
  }

  private readonly cookieCall: CookieCall = async (tool, args) => this.call(tool, args)

  /**
   * 长轮询事件流。默认只看新事件；传 `since` 从某个位置开始。
   *
   *   for await (const event of bp.events({ types: ['net.*'] })) { ... }
   *
   * 永远不会自己结束，靠 `break` 退出。
   */
  async *events(options: EventWaitOptions = {}): AsyncGenerator<EventRecord, void, void> {
    let since = options.since
    for (;;) {
      if (options.signal?.aborted) return
      const result = await this.transport.events({ ...options, since })
      if (options.signal?.aborted) return
      since = result.seq
      for (const event of result.events) {
        if (options.signal?.aborted) return
        yield event
      }
      if (result.busy) await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }

  /** 订阅某类事件，返回取消函数。取消会立刻掐断在途长轮询。 */
  on(type: string, handler: (event: EventRecord) => void): () => void {
    const controller = new AbortController()
    void (async () => {
      for await (const event of this.events({ types: [type], signal: controller.signal })) {
        if (controller.signal.aborted) return
        handler(event)
      }
    })().catch(() => undefined)
    return () => {
      controller.abort()
    }
  }

  /**
   * 收拾自己开的东西。
   * App 是用户日常在用的浏览器：连的是别人的实例时什么都不做，
   * 只有 SDK 自己拉起来的那份才关窗口（关完最后一个窗口 App 自己退出）。
   */
  async close(): Promise<void> {
    try {
      if (this.owned) {
        for (const env of this.owned.envs) {
          await this.transport.call('env_close', { env }).catch(() => undefined)
        }
      }
    } finally {
      await this.transport.close()
    }
  }
}

function resolveExplicitEndpoint(options: { api?: string; token?: string; endpoint?: Endpoint }): Endpoint | null {
  if (options.endpoint) return options.endpoint
  const api = options.api?.trim() || process.env.BROWSERPILOT_API?.trim()
  const token = options.token?.trim() || process.env.BROWSERPILOT_TOKEN?.trim()
  if (api || token) {
    return remoteEndpoint(api ?? '', token ?? '')
  }
  return null
}

/**
 * 连上一个已经跑着的 BrowserPilot。不启动任何进程。
 * 默认读取本机 `mcp.json` 连 `/api`；传了 `api` + `token`（或对应环境变量）则走远程 `/api`。
 */
export async function connect(options: ConnectOptions = {}): Promise<BrowserPilot> {
  const endpoint = resolveExplicitEndpoint(options) ?? readEndpoint()
  const transport = new Transport(endpoint, options.timeout ? { timeout: options.timeout } : {})
  if (!(await transport.ping())) {
    throw new TransportError(`${transport.label} 没有响应。BrowserPilot 可能已经关了。`)
  }
  return new BrowserPilot(transport, {})
}

/**
 * 拿到一个可用的 BrowserPilot：
 * - 传了 `api` + `token`（或环境变量）直接连远端 `/api`，不探测也不启动本机进程；
 * - 默认走本机 `mcp.json` `/api`：已经在跑就连上去，没跑就拉起桌面版并等端点就绪。
 */
export async function launch(options: LaunchOptions = {}): Promise<BrowserPilot> {
  const log = options.log ?? (process.env.BROWSERPILOT_DEBUG ? (message: string) => console.error(`[browserpilot] ${message}`) : () => {})
  const env = options.env ?? DEFAULT_ENV
  const timeoutMs = (options.timeout ?? 60) * 1000

  // 0. 显式给了远端 api+token 或 endpoint：直接连，不发现也不启动本机进程。
  const explicit = resolveExplicitEndpoint({ endpoint: options.endpoint, api: options.api, token: options.token })
  if (explicit) {
    const transport = new Transport(explicit)
    if (!(await transport.ping())) throw new TransportError(`${transport.label} 没有响应`)
    if (options.headless !== undefined) await applyHeadless(transport, env, options.headless)
    return new BrowserPilot(transport, { envId: env })
  }

  // 1. 本机已经有一个实例在跑：直接连，绝不拉起第二个。
  if (!options.exe) {
    const running = await runningEndpoint()
    if (running) {
      log(`连上已经在跑的实例 ${running.api || running.url}`)
      const transport = new Transport(running)
      if (options.headless !== undefined) await applyHeadless(transport, env, options.headless)
      return new BrowserPilot(transport, { envId: env })
    }
  }

  // 2. 找一份能用的，必要时下载。
  const located = locateApp({ exe: options.exe, version: options.version })
  const app = located ?? (await ensureApp({ exe: options.exe, version: options.version, offline: options.offline, onDownload: options.onDownload, log }))

  const strictVersion = options.strictVersion || process.env.BROWSERPILOT_STRICT_VERSION === '1'
  if (strictVersion && app.version && app.version !== APP_VERSION) {
    throw new InstallError(`SDK 对应 v${APP_VERSION}，本机装的是 v${app.version}（BROWSERPILOT_STRICT_VERSION 生效）`)
  }
  log(app.source === 'downloaded' ? `装了 v${app.version} 到 ${app.exe}` : `用已有的 ${app.exe}`)

  // 3. 拉起来并等 mcp.json 就绪。
  spawnApp(app.exe)
  const endpoint = await waitForEndpoint(timeoutMs, log)
  const transport = new Transport(endpoint)
  if (options.headless !== undefined) await applyHeadless(transport, env, options.headless)

  const owned: Owned = { exe: app.exe, source: app.source, envs: new Set([env]) }
  return new BrowserPilot(transport, { envId: env, appVersion: app.version, owned })
}

async function applyHeadless(transport: Transport, env: string, headless: boolean): Promise<void> {
  // headless=false 时不主动开窗：那会把用户正在用的窗口拉到前台。
  if (!headless) return
  await transport.call('env_open', { env, headless: true })
}

async function runningEndpoint(): Promise<Endpoint | null> {
  try {
    const endpoint = readEndpoint()
    const transport = new Transport(endpoint, { timeout: 2 })
    return (await transport.ping()) ? endpoint : null
  } catch {
    return null
  }
}

function spawnApp(exe: string): void {
  // detached：脚本崩了不能把用户日常在用的浏览器带走。
  const child = spawn(exe, [], { detached: true, stdio: 'ignore' })
  child.unref()
}

async function waitForEndpoint(timeoutMs: number, log: (message: string) => void): Promise<Endpoint> {
  const deadline = Date.now() + timeoutMs
  const file = mcpFile()
  let announced = false
  for (;;) {
    try {
      const endpoint = readEndpoint(file)
      const transport = new Transport(endpoint, { timeout: 2 })
      if (await transport.ping()) return endpoint
    } catch {
      /* 还没写出来，继续等 */
    }
    if (Date.now() > deadline) {
      throw new InstallError(
        `等了 ${Math.round(timeoutMs / 1000)}s，BrowserPilot 还没把 ${file} 写好或者端口不通。` +
          `打开 BrowserPilot 的 设置 → 通用，确认 MCP 是开着的。`
      )
    }
    if (!announced) {
      announced = true
      log('等 BrowserPilot 起来…')
    }
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
}

/** 找一份装好的 App，不做任何网络请求。给 doctor 用。 */
export function findInstalled(exe?: string): ReturnType<typeof locateApp> {
  return locateApp({ exe, offline: true })
}