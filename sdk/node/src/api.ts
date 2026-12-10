/**
 * 按用途分组的工具入口，省得到处写 `bp.call('plugin_run', ...)`。
 *
 * 每个方法就是一次工具调用：参数名和工具一致，返回载荷里的字段，不额外包一层。
 */
export type Caller = {
  call(name: string, args?: Record<string, unknown>, options?: { timeout?: number }): Promise<Record<string, unknown>>
}

export type TabLike = string | { id: string }

const tabId = (tab: TabLike): string => (typeof tab === 'string' ? tab : tab.id)

class Api {
  constructor(protected readonly client: Caller) {}

  protected call(tool: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const clean: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(args)) if (value !== undefined) clean[key] = value
    return this.client.call(tool, clean)
  }
}

export class Environments extends Api {
  async list(): Promise<Array<Record<string, unknown>>> {
    return ((await this.call('env_list')).envs as Array<Record<string, unknown>>) ?? []
  }

  /** 新建环境并打开窗口。remark 必填：写清楚这套环境是干什么的。 */
  create(name: string, remark: string): Promise<Record<string, unknown>> {
    return this.call('env_create', { name, remark })
  }

  open(env: string, headless?: boolean): Promise<Record<string, unknown>> {
    return this.call('env_open', { env, headless })
  }

  /** 关窗口，但保留登录态和标签会话。 */
  close(env: string): Promise<Record<string, unknown>> {
    return this.call('env_close', { env })
  }

  front(env: string, tab?: TabLike): Promise<Record<string, unknown>> {
    return this.call('env_front', { env, tabId: tab === undefined ? undefined : tabId(tab) })
  }

  update(env: string, patch: { name?: string; remark?: string }): Promise<Record<string, unknown>> {
    return this.call('env_update', { env, ...patch })
  }

  headless(env: string, headless = true): Promise<Record<string, unknown>> {
    return this.call('env_headless', { env, headless })
  }

  /** 删环境 = 删目录，登录态一起没。默认环境不能删。 */
  delete(env: string): Promise<Record<string, unknown>> {
    return this.call('env_delete', { env })
  }

  /** 导出 cookie，用来在别的机器上复现登录态。 */
  export(env: string): Promise<Record<string, unknown>> {
    return this.call('env_export', { env })
  }

  import(path: string, env?: string): Promise<Record<string, unknown>> {
    return this.call('env_import', { path, env })
  }
}

export class Tabs extends Api {
  async list(): Promise<Array<Record<string, unknown>>> {
    return ((await this.call('tab_list')).tabs as Array<Record<string, unknown>>) ?? []
  }

  async open(options: { env?: string; url?: string; group?: string } = {}): Promise<Record<string, unknown>> {
    const opened = await this.call('tab_open', { env: options.env, url: options.url ?? 'about:blank' })
    if (options.group && typeof opened.tabId === 'string') {
      await this.call('tab_group', { tabId: opened.tabId, groupId: options.group })
    }
    return opened
  }

  close(tab: TabLike): Promise<Record<string, unknown>> {
    return this.call('tab_close', { tabId: tabId(tab) })
  }

  activate(tab: TabLike): Promise<Record<string, unknown>> {
    return this.call('tab_activate', { tabId: tabId(tab) })
  }

  mute(tab: TabLike): Promise<Record<string, unknown>> {
    return this.call('tab_mute', { tabId: tabId(tab) })
  }

  restore(): Promise<Record<string, unknown>> {
    return this.call('tab_restore')
  }

  duplicate(tab: TabLike): Promise<Record<string, unknown>> {
    return this.call('tab_duplicate', { tabId: tabId(tab) })
  }

  closeOthers(tab: TabLike): Promise<Record<string, unknown>> {
    return this.call('tab_close_others', { tabId: tabId(tab) })
  }
}

export class Groups extends Api {
  async list(): Promise<Array<Record<string, unknown>>> {
    return ((await this.call('group_list')).groups as Array<Record<string, unknown>>) ?? []
  }

  create(env: string, name: string, color?: string): Promise<Record<string, unknown>> {
    return this.call('group_create', { env, name, color })
  }

  update(groupId: string, patch: { name?: string; color?: string }): Promise<Record<string, unknown>>
  update(env: string, id: string, patch: { name?: string; color?: string }): Promise<Record<string, unknown>>
  update(
    first: string,
    second: string | { name?: string; color?: string },
    third?: { name?: string; color?: string }
  ): Promise<Record<string, unknown>> {
    const groupId = typeof second === 'string' ? second : first
    const patch = (typeof second === 'string' ? third : second) ?? {}
    return this.call('group_update', { groupId, ...patch })
  }

  delete(groupId: string): Promise<Record<string, unknown>>
  delete(env: string, id: string): Promise<Record<string, unknown>>
  delete(first: string, second?: string): Promise<Record<string, unknown>> {
    return this.call('group_delete', { groupId: second ?? first })
  }

  /** group 传 undefined 表示移出分组。 */
  assign(tab: TabLike, group?: string): Promise<Record<string, unknown>> {
    return this.call('tab_group', { tabId: tabId(tab), groupId: group })
  }
}

export class Settings extends Api {
  async get(): Promise<Record<string, unknown>> {
    return ((await this.call('settings_get')).settings as Record<string, unknown>) ?? {}
  }

  update(fields: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.call('settings_set', fields)
  }
}

export class Plugins extends Api {
  async list(): Promise<Array<Record<string, unknown>>> {
    return ((await this.call('plugin_list')).plugins as Array<Record<string, unknown>>) ?? []
  }

  install(source: string | { path?: string; url?: string; slug?: string }): Promise<Record<string, unknown>> {
    if (typeof source === 'string') {
      const isUrl = /^https?:\/\//i.test(source.trim())
      return this.call('plugin_install', isUrl ? { url: source.trim() } : { path: source.trim() })
    }
    return this.call('plugin_install', source)
  }

  run(
    plugin: string,
    inputs: Record<string, unknown> = {},
    options: { task?: string; url?: string; newTab?: boolean; tabId?: string; env?: string } = {}
  ): Promise<Record<string, unknown>> {
    return this.call('plugin_run', { plugin, inputs, ...options })
  }

  cancel(options: { runId?: string; plugin?: string; tabId?: string; env?: string } = {}): Promise<Record<string, unknown>> {
    return this.call('plugin_cancel', options)
  }

  runBatch(
    plugin: string,
    rows: Array<Record<string, unknown>>,
    options?: string | { task?: string; env?: string; tabId?: string; concurrency?: number }
  ): Promise<Record<string, unknown>> {
    const extra = typeof options === 'string' ? { env: options } : (options ?? {})
    return this.call('plugin_batch', { plugin, rows, ...extra })
  }

  export(plugin: string, dest?: string): Promise<Record<string, unknown>> {
    return this.call('plugin_export', { plugin, ...(dest ? { dest } : {}) })
  }

  delete(plugin: string, options: { keepData?: boolean } = {}): Promise<Record<string, unknown>> {
    return this.call('plugin_delete', { plugin, ...options })
  }

  record(
    action: 'start' | 'stop',
    options: { name?: string; taskId?: string; taskName?: string; description?: string; outDir?: string } = {}
  ): Promise<Record<string, unknown>> {
    return this.call('plugin_record', { action, ...options })
  }
}

export class Net extends Api {
  captureStart(tab: TabLike): Promise<Record<string, unknown>> {
    return this.call('net_capture_start', { tabId: tabId(tab) })
  }

  captureStop(tab: TabLike): Promise<Record<string, unknown>> {
    return this.call('net_capture_stop', { tabId: tabId(tab) })
  }

  async captureList(tab: TabLike, urlContains?: string): Promise<Array<Record<string, unknown>>> {
    return ((await this.call('net_capture_list', { tabId: tabId(tab), urlContains })).requests as Array<Record<string, unknown>>) ?? []
  }

  /** 只读观测最近 XHR / Fetch 请求（免开启抓包，自动脱敏 Cookie 与 Token）。 */
  recent(
    tab: TabLike,
    options: {
      filter?: string
      status?: number | 'error'
      types?: string[]
      limit?: number
    } = {}
  ): Promise<Record<string, unknown>> {
    return this.call('net_recent', { tabId: tabId(tab), ...options })
  }

  get(reqId: string): Promise<Record<string, unknown>> {
    return this.call('net_get', { reqId })
  }

  export(tab: TabLike): Promise<Record<string, unknown>> {
    return this.call('net_export', { tabId: tabId(tab) })
  }

  mock(tab: TabLike, rules: Array<Record<string, unknown>>): Promise<Record<string, unknown>> {
    return this.call('net_mock', { tabId: tabId(tab), rules })
  }

  mockOff(tab: TabLike): Promise<Record<string, unknown>> {
    return this.call('net_mock_off', { tabId: tabId(tab) })
  }
}

export class History extends Api {
  async list(env: string, options: { query?: string; limit?: number } = {}): Promise<Array<Record<string, unknown>>> {
    return ((await this.call('history_list', { env, ...options })).history as Array<Record<string, unknown>>) ?? []
  }

  async remove(env: string, filter: { id?: string; url?: string; all?: boolean } = {}): Promise<number> {
    return Number((await this.call('history_remove', { env, ...filter })).removed ?? 0)
  }
}

export class Bookmarks extends Api {
  async list(env: string, query?: string): Promise<Array<Record<string, unknown>>> {
    return ((await this.call('bookmark_list', { env, query })).bookmarks as Array<Record<string, unknown>>) ?? []
  }

  add(env: string, url: string, title?: string): Promise<Record<string, unknown>> {
    return this.call('bookmark_add', { env, url, title })
  }

  async remove(env: string, filter: { id?: string; url?: string; all?: boolean } = {}): Promise<number> {
    return Number((await this.call('bookmark_remove', { env, ...filter })).removed ?? 0)
  }
}

export class Downloads extends Api {
  /** wait 是等活跃下载完成的秒数，最多 120。 */
  async list(wait?: number): Promise<Array<Record<string, unknown>>> {
    return ((await this.call('download_manage', { action: 'list', wait })).downloads as Array<Record<string, unknown>>) ?? []
  }

  directory(): Promise<Record<string, unknown>> {
    return this.call('download_manage', { action: 'dir' })
  }

  setDirectory(path: string): Promise<Record<string, unknown>> {
    return this.call('download_manage', { action: 'dir', path })
  }

  /**
   * 并发安全地将指定标签（或环境）的下一次下载绑定到 `path`（不改全局下载目录）。
   * - 不传 `wait` 时立即返回 `{ expectId, savePath }`，随后点击导出按钮并调 `awaitResult(expectId)`；
   * - 传 `wait`（秒）时直接阻塞等待下载完成并返回 `{ id, path, bytes, md5, sha256, state }`。
   */
  expect(
    path: string,
    options: {
      tab?: TabLike
      env?: string
      urlContains?: string
      overwrite?: boolean
      wait?: number
    } = {}
  ): Promise<Record<string, unknown>> {
    const { tab, ...rest } = options
    return this.call('download_manage', {
      action: 'expect',
      path,
      tabId: tab === undefined ? undefined : tabId(tab),
      ...rest
    })
  }

  /** 等待 `expectId` 或下载 `id` 完成并返回 `{ id, path, bytes, md5, sha256, state }`。 */
  awaitResult(id: string, wait = 60): Promise<Record<string, unknown>> {
    return this.call('download_manage', { action: 'await', id, wait })
  }

  private act(action: string, id?: string): Promise<Record<string, unknown>> {
    return this.call('download_manage', { action, id })
  }

  open(id: string): Promise<Record<string, unknown>> {
    return this.act('open', id)
  }

  show(id: string): Promise<Record<string, unknown>> {
    return this.act('show', id)
  }

  copy(id: string): Promise<Record<string, unknown>> {
    return this.act('copy', id)
  }

  pause(id: string): Promise<Record<string, unknown>> {
    return this.act('pause', id)
  }

  resume(id: string): Promise<Record<string, unknown>> {
    return this.act('resume', id)
  }

  cancel(id: string): Promise<Record<string, unknown>> {
    return this.act('cancel', id)
  }

  retry(id: string): Promise<Record<string, unknown>> {
    return this.act('retry', id)
  }

  remove(id: string): Promise<Record<string, unknown>> {
    return this.act('remove', id)
  }

  clear(): Promise<Record<string, unknown>> {
    return this.act('clear')
  }
}

export class Sessions extends Api {
  /** 关窗口时保存的标签组，下次打开同一环境时恢复。 */
  async list(env: string): Promise<Array<Record<string, unknown>>> {
    const data = await this.call('session_list', { env })
    return (data.sessions ?? data.list ?? []) as Array<Record<string, unknown>>
  }

  /** 把当前打开的标签存成这套环境的会话。 */
  save(env: string): Promise<Record<string, unknown>> {
    return this.call('session_save', { env })
  }

  /** 按会话重开标签；窗口没开就顺带开，已有的标签不重复开。 */
  restore(env: string): Promise<Record<string, unknown>> {
    return this.call('session_restore', { env })
  }

  clear(env: string): Promise<Record<string, unknown>> {
    return this.call('session_clear', { env })
  }
}

export class Network extends Api {
  /** 每套环境自己的出口：代理、UA、语言、WebRTC 策略。 */
  get(env: string): Promise<Record<string, unknown>> {
    return this.call('network_get', { env })
  }

  set(
    env: string,
    options: {
      proxy?: Record<string, unknown>
      userAgent?: string
      acceptLanguages?: string
      timezone?: string
      locale?: string
      webrtcPolicy?: string
    } = {}
  ): Promise<Record<string, unknown>> {
    return this.call('network_set', { env, ...options })
  }
}
