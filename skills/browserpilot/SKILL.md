---
name: browserpilot
description: >-
  通过 BrowserPilot 操作本机浏览器：环境、标签、无障碍树、批量动作、插件（.zip 多任务与生命周期）和插件市场。
  用户要求打开网页、沿用已登录的环境、执行或开发插件、安装插件包时使用。
---

# BrowserPilot

BrowserPilot 是给 Agent 用的本机浏览器。一个进程里可以开多套环境，一套环境一扇窗口，同一套环境里的标签共享登录。不要另开 Chrome，也不要再启动一份 BrowserPilot。

## 安装

用户把 README 里的那句话发给你时，按下面做完，不要改其它 MCP 服务器。

1. 把本文件安装到你自己的用户级 skills 目录，目录名用 `browserpilot`。
2. 读取本机端点文件。Windows 是 `%APPDATA%\BrowserPilot\mcp.json`，macOS 是 `~/Library/Application Support/BrowserPilot/mcp.json`，Linux 是 `~/.config/BrowserPilot/mcp.json`。
3. 文件不存在时，请用户先打开一次 BrowserPilot，并在设置里打开 MCP。
4. 只注册名为 `browserpilot` 的这一条。`Authorization` 的值是 `Bearer ` 加上文件里的 `token`。不要在回复、日志或仓库里打印令牌。
5. BrowserPilot 要开着。关掉之后这些连接都会失败。

## 命令行

MCP 不可用时，直接运行 `browserpilot`（支持 Windows / macOS / Linux）。默认自动读取本机 `mcp.json` 连接本地 `/api/*`（窗口没开时会自动拉起 BrowserPilot）；若需调用远程服务器上的实例，传 `--api <https://host/api> --token <令牌>`（或设置环境变量 `BROWSERPILOT_API` 与 `BROWSERPILOT_TOKEN`）。

```text
browserpilot tools
browserpilot schema plugin_run
browserpilot call plugin_list
browserpilot call plugin_run --plugin page-title --task extract-links --json-file args.json
```

中文参数写进 UTF-8 的 JSON 文件，用 `--json-file`（例如 `plugin_run` 的文件结构为 `{"plugin": "插件slug", "task": "任务id", "inputs": {"关键词": "..."}}`）。不要在命令行里手写带中文的 `--json`。

## 找工具与节省 Token

需要把 BrowserPilot 介绍给别的 Agent 时，调 `connect_info`：返回一段接入提示词（MCP 地址和口令、skill 安装地址、命令行用法），`copy: true` 会同时写进剪贴板。口令只在本机用，不要转发。

99 个原子工具默认按需加载：上下文一开始只暴露 14 个高频核心工具，其余 85 个通过 `search_tools` 检索：
- 关键词查询 `search_tools({ query: "..." })` 默认返回紧凑摘要 `{ name, group, description, params }`，避免大段 JSON Schema 撑爆上下文；
- 锁定目标工具后传 `name` 或 `names: [...]`（或 `fullSchema: true`）再取完整 `inputSchema`。

省流与提速优先规则：
1. **读结构不看图**：优先调 `page_tree({ mode: "interactive", viewportOnly: true })` 读取可交互无障碍元素树（已自动去除父子重复的 `StaticText`）；同页连续操作后加 `diff: true` 只拿新增和变化的节点。
2. **动作捎带元素树**：`page_navigate`、`page_click`、`page_type` 支持传 `returnTree: "interactive" | "diff" | "full"`，一次调用完成动作并拿回最新元素树，省掉下一轮查询。
3. **确定性步骤合并**：填表加提交等连续确定性操作直接调 `page_batch({ steps: [...], finalTree: "interactive" })`，单次往返顺序跑完。
4. **截图与大文本落盘**：必须截图留档但不需要模型看画面时，给 `page_screenshot` / `window_screenshot` 传 `returnImage: false`（仅落盘返回路径，零图片 Token）；长文档用 `page_extract_doc({ savePath })`、大响应体用 `page_fetch({ saveTo })` 直接写磁盘。
5. **固化高频流程**：同一站点的重复流程用 `plugin_record` 录制成标准 TypeScript `.zip` 插件，后续调 `plugin_run` 一次完成，模型推理消耗趋近于零。

## 操作

环境编号是 `env-`。默认环境是 `env-default`，名称是「默认」，不能删除。没写 `env` 就用它。人新建的窗口都是有头的。`env_open` 才可以 `headless: true`。关掉窗口不清登录。新建环境用 `env_create`，`name` 写环境名，`remark` 必填，写清这套环境用来做什么；之后用 `env_update` 改名或改备注。

标签编号是 `tab-`，全局唯一，关掉后不复用。只给 `tab-` 就能在所有窗口里找到。找不到就失败，不要另开一个标签。所有工具的标签参数都叫 `tabId`，不叫 `tab`。传错参数名会直接报错并列出合法参数。

点、输入、滚动这些操作不会把浏览器窗口拽到前台；其中 `via: "inject"`、`"pointer"`、`page_script`、`page_tree`、`page_fetch`、`page_extract_doc` 支持后台标签并发操作，硬件级 `cdp` / `native` 事件会自动切到目标标签。需要让用户看到窗口（人工交接、演示、录屏前）用 `env_front`。

`pierce: true` 能进 Shadow DOM 和同源 iframe，顶层查不到时还会自动查跨域 iframe（OOPIF）；跨域 iframe 里的元素也可给 `page_click` / `page_hover` / `page_type` / `page_script` 传 `frame`（框架 URL 里的一段）。

`page_type` 默认采用单次 `Input.insertText` 批量写入（中英文都毫秒级完成），只有页面依赖逐键 `keydown/keyup` 监听时才传 `perKey: true` 或 `delayMs`；多行文本可传 `entry: "paste"`。填表优先用 `page_type` 的 `label`（按关联标签、placeholder、name 找输入框），比写 selector 稳。

原生滚动容器（overflow）用 `page_scroll`；响应指针拖拽的组件（轮播、滑块手柄、拖拽排序、画布平移）统一用 `page_drag`：支持起点 + `dx`/`dy`、按方向滑动 `direction: "up" | "down" | "left" | "right"`（可配 `untilSelector` / `untilXpath` 滑到目标出现为止）、拖到另一元素 `toSelector` / `toText`，以及轨迹模式 `track: "human" | "linear"`。

在线 PS、画板、Canvas 编辑器这类页面：鼠标拖拽如果没反应，给 `page_click` / `page_drag` / `page_draw` 传 `via: "pointer"`，派发完整的 PointerEvent 序列。坐标用 `canvasX` / `canvasY` 配 `selector` 指向画布元素，按元素左上角自动换算。被广告 iframe 或全屏遮罩挡住时，先 `page_overlay`（`action: "list"` 查看，`action: "dismiss"` 清理）。

需要读页面上的链接、编号、订单号这类文字时，用 `page_script` 读 DOM，不要从截图里认字。遇到腾讯文档、飞书文档、Notion、语雀这类**虚拟滚动页面或 Canvas 在线表格**（视口外 DOM 不挂载、`page_tree` 一次拿不全）时，直接调 `page_extract_doc`：自动完成逐屏滚动去重采集并还原滚动条，一次返回完整 `markdown`、`tables` 数组与分享夹子链接，大文档可传 `savePath` 直接存盘。

需要在真实登录态下调站点接口或上传本地大文件（绕过复杂 CSRF 握手与跨子域网关 `403`）时，用 `page_fetch`：支持 `method`、`headers`、`json`、`form` 以及 `multipartFiles: [{ field: "file", localPath: "/abs/path.zip" }]`。文件由主进程从本机磁盘直接分块塞进页面 `FormData` 并发出，天然携带浏览器当前环境的 Cookie、`Origin` 与同站指纹，**全程不需要也不应该把 Cookie 或文件内容读进对话上下文**；二进制响应可传 `saveTo` 直接落盘并返回 `sha256`。

`page_tree` 返回的每行带编号（如 `[e12] button "提交"`），可原样传给 `page_click` / `page_hover` / `page_type` 的 `ref`，不用记选择器；导航或重新读取元素树后编号更新。

定位优先用 `text`（默认包含匹配，`textMatch: "exact"` 精确匹配），或用 `role` + `name`（`nameMatch: "exact"`）；也可用 `xpath` 或 `selector`。`within` 把搜索限制在某个 CSS 容器里（支持 `:has-text("...")`），`index` 取第几个匹配（从 0 开始）。点击、输入、粘贴、选择必须恰好匹配一个元素。按截图点坐标时，把 `page_screenshot` 返回的 `shotId` 原样传给 `page_click` / `page_hover` / `page_type` 的 `shotId`，`x`、`y` 直接填图片上的刻度像素（整页和局部裁剪都会自动换算）。

`page_inspect` 识别元素类型（video/image/canvas/audio/link/input/text）和地址，或带 `x`、`y` 反查坐标命中的元素；`page_save_media` 抓媒体文件（直链直接下，MSE/DASH/m3u8 流自动调 ffmpeg 拉取）；`page_record_video` 用 captureStream 实时录网页视频。

书签、历史、会话、Cookie 都能用工具直接管：`bookmark_list` / `bookmark_add` / `bookmark_remove`；`history_list` / `history_remove`；`session_list` / `session_save` / `session_restore` / `session_clear`；`cookie_list` / `cookie_set` / `cookie_remove`。这些数据按环境隔离，Cookie 值含登录凭证，不要贴进对话。密码由使用者自己管理（`password_list` 只列出站点和账号，不含明文密码）。

网页里的下载用 `download_manage` 管理，默认接管到系统下载目录。**需要把某次下载存到指定路径时，优先用并发安全的单次预约（不要改全局下载目录）**：先调 `download_manage` 传 `action: "expect"`、`tabId` 和目标绝对路径 `path` 拿到 `expectId`，再去点导出按钮，最后调 `download_manage` 传 `action: "await"`、`id: expectId`、`wait: 60`，直接返回落盘 `path`、`bytes`、`md5` 和 `sha256`。同时支持 `list`、`dir`、`open`、`show`、`copy`、`pause`、`resume`、`cancel`、`retry`、`remove` 与 `clear`。

## 截图、窗口截图与窗口录屏

工具命名严格区分语义：
- `page_tree`：读取网页无障碍元素树文本（**不是截图**）。
- `page_screenshot`：截取网页视口或元素画面（不含地址栏和标签栏）。默认叠 100px APCA 自适应坐标网格并以 `1x` CSS 分辨率编码 JPEG（体积小、主进程纯内存渲染）；传 `grid: false` 时默认输出无损 PNG（也可显式指定 `format: "jpeg" | "png"`）。
- `window_screenshot`：截取应用合成窗口画面（含标签栏、地址栏、网页、遮罩、交接提示与弹层，支持 `x/y/width/height` 局部裁剪、`format` 与 `returnImage`），专供 GUI 检视，不要拿 `window_screenshot` 的坐标点网页。
- `window_record`：录制有头窗口的操作过程为 MP4（`action: "start" | "status" | "stop"`，默认最长 300 秒，可设 `maxSeconds`）。

## 等待、网络与调试

- `page_navigate` 默认 `waitUntil: "domcontentloaded"`（更快返回，不必傻等慢速第三方统计脚本），重度传统多页跳转可传 `waitUntil: "load"`。
- `page_wait` 统一负责三类等待：`state: "appear"`（元素出现，页内 `MutationObserver` 零轮询唤醒）、`state: "gone"`（元素消失）、`state: "load"`（页面加载停止），以及 `stable: 0.5`（布局稳定）。
- 网络工具区分零配置近期观测与完整抓包会话：
  - `net_recent`：**零配置免开启抓包**，随时查看当前标签最近的 XHR / Fetch 请求（`method`、`url`、`status`、请求字段与响应摘要，自动抹除 `Cookie` / `Authorization` 等鉴权头），排查 `403` 或找接口路径优先用它。
  - `net_capture_start` / `net_capture_list` / `net_get` / `net_capture_stop` / `net_export`：显式挂载 CDP 抓包会话，用于读取完整响应体或导出 HAR。
  - `net_mock` / `net_mock_off`：按规则拦截请求返回假数据。
  - `network_get` / `network_set`：实时查看或修改单套环境的代理、User-Agent、语言、时区与 WebRTC 策略。

弹窗默认自动应答不会卡住标签（alert 关闭，confirm 取消，prompt 返回 null）；需要让下一个确认框点「确定」时，先调 `page_dialog({ action: "accept", once: true })` 再触发点击。遇到需要人工确认、登录或人机验证的环节，调用 `page_handoff` 交由使用者在浏览器界面直接完成，完成后调 `page_unlock` 恢复。

## 多任务与完整生命周期插件（Plugin `.zip`）

BrowserPilot 的自动化包统称**「插件（Plugin `.zip`）」**（与谷歌 Chrome 的 `.crx`「扩展 Extension」区分开）。一个插件对应一类站点或业务域（例如微信公众号助手、网页信息工具箱），支持在同一个 `.zip` 包内声明**多个子任务（`tasks`）**与**完整生命周期钩子**。

1. **`manifest.json` 多任务声明**：
   - 顶层声明 `slug`、`name`、`version`、`defaultTask` 及 `tasks: [{ id, name, description, matches?, targetMode?, params? }]`；
   - 每个子任务可拥有独立的 URL `matches`（地址栏快捷面板会按当前网页精准筛选匹配的子任务）、`targetMode`（`active-page` / `new-tab` / `pure` / `auto`）与专属参数表单 `params`。
2. **`definePlugin` 完整生命周期与持久化存储**：
   - 从 `browserpilot-sdk/plugin` 导入 `definePlugin({ onInstall, onUpgrade, onUninstall, beforeTask, afterTask, tasks: { ... } })`（单任务旧格式 `export default async function run(ctx)` 仍可直接运行）；
   - `onInstall`（首次安装）与 `onUpgrade`（版本变化，带 `previousVersion`）在 `plugin_install` 时以事务方式运行，抛错自动回滚到上一版本；
   - `onUninstall` 在 `plugin_delete` 卸载前执行（10 秒超时保护）；
   - `beforeTask` / `afterTask` 在任意子任务执行前后运行；
   - `ctx.dataDir` 与 `ctx.storage`（`get` / `set` / `delete` / `clear` / `all`）落盘于独立目录 `userData/plugin-data/<slug>`，升级 `.zip` 包时数据完好保留，卸载时默认一并清理（传 `keepData: true` 可保留）。
3. **插件工具集**：
   - `plugin_list`：列出已安装插件及其 `tasks` 清单；
   - `plugin_install`：从本地 `.zip` 路径 `path` 或远程 `url` 安装/升级插件并触发 `onInstall` / `onUpgrade`；
   - `plugin_run` / `plugin_batch`：传 `plugin` + `task`（或简写 `plugin: "slug/taskId"`）执行指定子任务，多任务插件未指定 `task` 且无 `defaultTask` 时会报错并列出可选任务；
   - `plugin_cancel`：实时中止运行中的任务；
   - `plugin_export`：导出 `.zip` 包；
   - `plugin_delete`：触发 `onUninstall` 并卸载插件（可选 `keepData: true`）；
   - `plugin_record`：`action: "start" | "stop"`（可指定 `taskId` / `taskName` 与 `outDir`）将原子工具调用直接生成为 `definePlugin` 多任务标准 TS 工程（参考仓库 `examples/plugin-template/`）。
