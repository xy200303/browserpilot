---
name: browserpilot
description: >-
  通过 BrowserPilot 操作本机浏览器：环境、标签、点击、工作流和工作流市场。
  用户要求打开网页、沿用已登录的环境、执行或编写工作流、从 GitHub 下载工作流时使用。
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
browserpilot schema workflow_run
browserpilot call workflow_list
browserpilot call workflow_run --json-file args.json
```

中文参数写进 UTF-8 的 JSON 文件，用 `--json-file`（例如 `workflow_run` 的文件结构为 `{"name": "工作流名称", "inputs": {"关键词": "..."}}`）。不要在命令行里手写带中文的 `--json`。

## 找工具

需要把 BrowserPilot 介绍给别的 Agent 时，调 `connect_info`：返回一段接入提示词（MCP 地址和口令、skill 安装地址、命令行用法），`copy: true` 会同时写进剪贴板。口令只在本机用，不要转发。

工具默认按需加载：一开始只看到核心工具，其它先 `search_tools` 搜——`query` 会匹配名称、描述和分组，多个词用空格分隔（全部命中才算），`page` / `page_size` 翻页，传 `name` 取单个工具的完整定义。结果里带参数 schema，查到后直接用 name 调用，不用猜参数。

命令行用 `browserpilot search 关键词 [--page N] [--page-size N] [--json]` 搜，`browserpilot tools` 始终列全量；设置 > 通用里的「工具列表」可以切回「全部」，让所有工具一次出现在上下文里。

## 操作

环境编号是 `env-`。默认环境是 `env-default`，名称是「默认」，不能删除。没写 `env` 就用它。人新建的窗口都是有头的。`env_open` 才可以 `headless: true`。关掉窗口不清登录。新建环境用 `env_create`，`name` 写环境名，`remark` 必填，写清这套环境用来做什么；之后用 `env_update` 改名或改备注。

标签编号是 `tab-`，全局唯一，关掉后不复用。只给 `tab-` 就能在所有窗口里找到。找不到就失败，不要另开一个标签。所有工具的标签参数都叫 `tabId`，不叫 `tab`。传错参数名会直接报错并列出合法参数。

点、输入、滚动这些操作会自动把那扇标签切到活动标签，但**不会把窗口拽到前台**；需要让用户看到窗口（人工交接、演示、录屏前）用 `env_front`。刚切过去时节点偶尔会失效，工具会自动重试一次。

`pierce: true` 能进 Shadow DOM 和同源 iframe：点击、输入、粘贴、下拉、等待、悬停、元素截图、inspect/save_media 都走这条；跨域 iframe 里的元素给 `page_click` / `page_hover` / `page_type` 传 `frame`（src 里的一段），再配 selector/xpath 或 text，不用自己算 iframe 偏移。

多行文本、整段文档给 `page_type` 传 `entry: "paste"`，不要逐键输入，部分页面会把逐键的回车改掉。填表优先用 `page_type` 的 `label`（按关联标签、placeholder、name 找输入框），比写 selector 稳。

`page_swipe` 只对响应指针拖拽的组件（轮播、滑块、拖拽排序）有效；原生滚动容器（overflow）用 `page_scroll`，横向滚动用 `page_script` 设 `scrollLeft`。

在线 PS、画板、Canvas 编辑器这类页面：鼠标拖拽如果没反应，给 `page_click` / `page_drag` / `page_draw` 传 `via: "pointer"`，会派发完整的 PointerEvent 序列（pointerId、pointerType、buttons）。
坐标用 `canvasX` / `canvasY` 配 `selector` 指向画布元素，按元素左上角自动换算，不用自己加 canvas 偏移。
被广告 iframe 或全屏遮罩挡住时，先 `page_overlay`（action=list 看，dismiss 隐藏广告并点常见关闭按钮）。

元素被固定顶栏之类的东西盖住时，`page_click` 会明确报「被挡住」，不会盲点；先 `page_scroll` 把它滚到中间再点。

需要读页面上的链接、编号、订单号这类文字时，用 `page_script` 读 DOM，不要从截图里认字——大小写和形近字很容易看错。遇到腾讯文档、飞书文档、Notion、语雀这类**虚拟滚动页面或 Canvas 在线表格**（视口外 DOM 不挂载、`page_snapshot` 一次拿不全）时，直接调 `page_extract_doc`：工具会自动定位滚动容器、从头逐屏采集去重并还原滚动条（纯画布表格还会自动兜底复制并还原剪贴板），一次返回完整 `markdown`、`tables` 数组与分享夹子链接，大文档可传 `savePath` 直接存盘。

需要在真实登录态下调站点接口或上传本地大文件（例如绕过复杂 CSRF 握手、跨子域网关 `403`）时，用 `page_fetch`：支持 `method`、`headers`、`json`、`form` 以及 `multipartFiles: [{ field: "file", localPath: "/abs/path.zip" }]`。文件由主进程从本机磁盘直接分块塞进页面 `FormData` 并发出，天然携带浏览器当前环境的 Cookie、`Origin` 与同站指纹，**全程不需要也不应该把 Cookie 或文件内容读进对话上下文**；二进制响应也可传 `saveTo` 直接落盘并返回 `sha256`。

`page_snapshot` 返回的每行带编号（如 `[e12] button "提交"`），可以把它原样传给 `page_click` / `page_hover` / `page_type` 的 `ref`，不用记选择器；导航或重新快照后编号失效。

定位优先用 `text`（页面上可见的文字，默认包含匹配，`textMatch: "exact"` 精确匹配），或用 `role` + `name`（可访问角色和名称，`nameMatch: "exact"`）；也可以用 `xpath` 或 `selector`。`within` 把搜索限制在某个 CSS 容器里（支持 `:has-text("...")`，例如 `.row:has-text("订单 123")`），`index` 取第几个匹配（从 0 开始），适合“这一行里的删除按钮”“第 3 个卡片”。`offsetX` / `offsetY` 相对元素中心偏移。点击、输入、粘贴、选择必须恰好匹配一个元素。匹配到多个就停，不取第一条。画布上没有稳定节点时，`page_click` 用 `x` 和 `y`；按截图点坐标时，最省事的是把 `page_screenshot` 返回的 `shotId` 原样传给 `page_click` / `page_hover` / `page_type` 的 `shotId`，`x`、`y` 直接用图片像素（整页和局部截图都会自动换算，不要自己除 DPR）；也可以把返回的 `width`、`height` 传给 `shotWidth`、`shotHeight` 手动换算；按 `captcha_panel` 这类裁剪图点坐标时，再带上 `shotX`、`shotY`（rect 前两个值）和 `shotScale`（scale）。`page_click` 加 `button: "right"` 是右键。`page_inspect` 识别元素类型（video/image/canvas/audio/link/input/text）和地址；`page_save_media` 抓媒体文件：直链直接下，B站这类 MSE 流媒体自动抓 DASH 轨（没有 ffmpeg 会自动装到用户目录 tools/，其它平台的 m3u8/mpd 清单也交给 ffmpeg 拉）；`page_record_video` 是最后的兜底——把正在播放的视频用 captureStream 实时录成 webm，任何能播的站都行，代价是要播完。

书签、历史、会话、Cookie 都能用工具直接管，不用去点界面：`bookmark_list` / `bookmark_add`（同网址再传就改标题）/ `bookmark_remove`（id、url 或 all）；`history_list` / `history_remove`（导航会自动记录，不用手动加）；`session_list` / `session_save` / `session_restore` / `session_clear`（会话就是关窗口时保存的标签组）；`cookie_list` / `cookie_set` / `cookie_remove`（按域名或 url + name）。这些数据都按环境隔离，传 `env` 指定，不传就是默认环境。Cookie 值里可能有登录令牌，别贴进对话里。

密码由使用者自己管：登录提交时自动记下账号密码，下次打开同站自动填入，设置 > 密码 里能看和删。没有读取明文密码的工具，也不要试图从页面里导出它；需要登录就让自动填充生效，或者让使用者接手。

网页里的下载（按钮、链接触发的）默认接管到系统下载目录（Windows 的「下载」、macOS / Linux 的 Downloads），重名自动加序号。**需要把某次下载存到指定路径时，优先用并发安全的单次预约（不要来回改全局下载目录）**：先调 `download` 传 `action: "expect"`、`tabId` 和目标绝对路径 `path`（文件或目录均可）拿到 `expectId`，再去点导出按钮，最后调 `download` 传 `action: "await"`、`id: expectId`、`wait: 60`，直接返回落盘 `path`、`bytes`、`md5` 和 `sha256`。常规列表查询用 `action: "list"`（加 `wait` 等活跃下载结束）；管理单条记录支持 `open`、`show`、`copy`、`pause`、`resume`、`cancel`、`retry`、`remove` 与 `clear`；确实要改全局目录再用 `action: "dir"` 加 `path`（传 `default` 恢复系统目录）。`page_save_media` / `page_record_video` / 窗口录屏不给 `savePath` 时也存进默认下载目录。

截图默认带 100px 红色坐标网格和刻度。坐标原点跟着点击目标走，不跟着图片走：`page_screenshot` 无论整页还是元素/区域截图，刻度都是页面视口坐标，局部截图左上角角标写着裁剪起点（例如 `(424, 261)`），照着读数直接用 `x`/`y` 点网页，不用自己加偏移；`window_preview` 无论整窗还是局部截图，刻度都是应用内容区坐标、0 在内容区左上角（不含系统标题栏），局部截图同样带起点角标，给 GUI 自动化用。网格颜色按每 32px 小块的背景自动计算：亮底深线、暗底浅线，色相跟随背景并压低彩度，按 APCA 对比度保证可读；内容密集的局部截图可以传 `edgeOnly: true`，只画四边刻度、不铺满整张图。返回里的 `origin` 就是图片左上角对应的坐标。传 `grid: false` 或 `0` 关闭，传数字改间距（10–500）；网格越密数字标注自动抽稀，只看线不挤字。网格是截图后合成的，不碰页面，也不会闪。

`page_screenshot` 只截网页视口，不含地址栏、标签栏和遮罩。图片会作为 MCP image 内容直接返回，你能看到画面；同时返回 `path`、`width`、`height`、`bytes`、`origin`、`coordinateSpace`，图太大时只给路径。要看应用画面用 `window_preview`：它把主界面、网页、遮罩、交接提示和弹层合成一张图，默认整窗，传 `x/y/width/height` 可只截局部（应用内容区 CSS 像素），返回图片、路径、像素宽高和 `origin`。它是合成预览，不是系统级窗口截图；只对有头窗口有效。网页里的点击坐标仍用 `page_screenshot`，不要拿 `window_preview` 的坐标点网页。0.13.13 及更早的版本没有图片内容、`window_preview` 和录屏状态查询，以实际 `tools` 列表为准。

要录一段操作过程，用 `screen` 的 `action: start`（只对有头窗口生效，默认 300 秒自动停，最长 3600；加 `maxSeconds` 改时长）。中途 `action: status` 查是否在录和已录秒数，结束时 `action: stop` 写成 mp4，返回 `path`、`seconds`、`bytes`。录屏期间不要关窗口。

导航后或触发异步渲染后用 `page_wait` 等元素出现或消失，也能 `stable: 0.5` 等布局不再变化（广告撑开、图片字体加载之后用），不要写死 sleep 循环。`page_key` 的快捷键用 `ctrl+a`、`shift+enter` 这种写法，修饰键只认 ctrl、shift、alt、meta。

定位器默认只查顶层文档。加 `pierce: true` 可穿透 Shadow DOM、同源 iframe，顶层查不到时还会自动查跨域 iframe（OOPIF）；穿透查到的目标会先滚进视口再点。`page_script` 的 `frame` 参数（填框架 URL 的一段，如 graph.qq.com）可以在跨域 iframe 里跑脚本；脚本报错时会直接带上页面控制台最近的错误，不用再单独调 `page_console`。`page_cdp_batch` 可以直接发 `Target.attachToTarget` 返回的会话里的命令。

其它好用的新工具：`net_log` 只读查看标签最近的 XHR / Fetch 请求（返回 `method`、`url`、`status`、请求参数结构与响应摘要，自动抹掉 `Cookie` / `Authorization` 等敏感头；若此前未开抓包会自动开启并从浏览器性能资源表兜底读取最近请求 URL，排查 `403` 或找接口路径优先用它；需要完整抓包控制还有 `net_start` / `net_list` / `net_get` / `net_stop` / `net_export`）；`page_inspect` 带 x、y 反查坐标命中的元素（标签、id、class、类型）；`page_watch` 盯住元素等它变化；`net_mock` / `net_mock_off` 拦截请求返回假数据；`network_get` / `network_set` 读取或实时修改单套环境的代理（direct / fixed / pac）、User-Agent、语言、时区与 WebRTC 策略（无需重启）；`env_export` / `env_import` 导出导入环境登录（Cookie 文件含机密，只在本机用）；`captcha_read` 用 ddddocr 读文字验证码。工具失败时会自动附一张现场截图（errorShot）。

拖拽要精确距离时用 `page_drag`（起点 + `dx`/`dy`，轨迹拟人），不要用 `page_swipe`。 工作流里要沿曲线落笔用 `stroke` 节点（`locator` + `path` + `viewBox`），它发真实指针事件，画进站点的文档而不是只改屏幕像素。画板上作画用 `page_draw`：路径点数组、SVG 路径（path + viewBox + 目标区域，支持贝塞尔和椭圆弧）；目标区域优先传 `selector`，工具自己量元素矩形，path 按 viewBox 缩放、points 按元素内部坐标算，不要手抄 x/y/width/height（抄来的坐标会过期）、平滑曲线（smooth）或标准图形（shape: circle/rect/triangle/heart/star）。点可以带 `pressure`、`tiltX`、`tiltY`、`twist`，走 cdp 时按 pen 笔发。默认画完会读画布像素校验一次，返回 `check`：`empty` 表示一个点都没画上（笔没选中、颜色同背景、坐标在画布外），`wiped` 表示画上又被站点重绘抹掉（说明它只在屏幕空间，没进文档）；读不到 2D 上下文（WebGL、跨域）时 `check.supported` 为 false。不想多等这半秒就传 `verify: false`。 同一个工具给 `script` 就是海龟画图（和 Python turtle 一样）：每行一条命令，fd/bk/lt/rt/goto/penup/pendown/circle/beginfill/endfill，能填色。要连着发一组 CDP（比如按下、移动、松开的输入序列）用 `page_cdp_batch`，中间不断开调试会话。

弹窗不会再卡住标签：alert 直接关掉，confirm 默认返回取消、prompt 返回 null；要让某个确认框点「确定」，先调 `page_dialog` 传 `action: "accept"`（`once: true` 只作用于下一个弹窗），再点按钮。最近弹窗和当前策略用 `page_dialog` 的 `action: "list"` 查。

窗口和标签的生命周期：`env_close` 关窗保留登录（`env_delete` 才清登录），`env_headless` 运行中切有头/无头；`tab_restore` 恢复刚关掉的标签，`tab_duplicate` 复制标签，`tab_close_others` 关掉同窗口其它标签，`tab_mute` 切静音；`group_delete` 删分组，组里的标签保留。

页面侧：`page_hover` 悬停触发下拉菜单和悬浮提示；`page_click` 的 `count: 2` 是双击；`page_screenshot` 传 xpath / selector 截元素、传 x/y/width/height 截区域；`page_console` 看控制台和 JS 错误（`action: "clear"` 清空）；`page_find` 在页面里查找文字（相当于 Ctrl+F，用选区高亮）；`page_wait_load` 等加载完成。系统剪贴板用 `clipboard_read` / `clipboard_write`。

设置和数据：`settings_get` / `settings_set`（支持 language、tabLayout、searchEngine、passwordSave、passwordAutofill、batchConcurrency、headlessLimit、maxLiveTabs、tabHibernateMinutes、closeIdleMinutes、cacheCleanup、toolMode），`permission_list` 看站点权限，`password_list` 看已保存账号（不含密码）。

工具默认 90 秒超时，录屏、保存媒体、工作流等长任务单独放行；超时提示会指向 `page_dialog` 和 `page_navigate`。

验证码：滑块用 `captcha_detect` / `captcha_solve`（识别、拖拽、结果检查一次完成，`engine` 可选 cv / ddddocr / onnx，默认 auto）。工作流里有 `captcha` 节点，可以把「过验证码」编进任何流程；市场里的「极验滑块验证码」工作流装好后，在任何网站遇到极验弹窗直接 `workflow_run` 按名称跑，不用 inputs。其它类型（图标点选、五子棋、交换消除等）用 `captcha_panel` 把验证码区域截成图，你自己读图算出点击位置或移动方向，按返回的 `mapping` 把图上传像素换算成 CSS 坐标（page_click/page_drag 带 shotX/shotY/shotScale 直接换算），再用 `page_click` 或 `page_drag` 操作。点选类点完要按面板上的确认按钮（OK）；五子棋和交换消除是「点一下起点、再点一下目标」，不是拖拽。操作完用同样的截图确认结果，失败就重新截新题目再来。文字验证码用 `captcha_read`（ddddocr）。

一次任务用已经打开的环境和标签。做完调用 `page_unlock`，遮罩不要留着。需要人接手时用 `page_handoff`。

工作流（Workflow 2.0）采用单文件 JavaScript 模块（`export const meta = { name, matches, targetMode, params }` + `export default async function run({ page, bp, inputs, step, output, console })`）：`page` 直接提供与 Node SDK 同构的完整定位与浏览器能力（`goto`、`click`、`fill`、`getByRole`、`getByText`、`getByLabel`、`frameLocator`、`fetch`、`extractDoc`、`netLog`、`expectDownload`、`drag`、`draw`、`saveMedia`、`solveCaptcha`、`handoff`），`bp.call(tool, args)` 可直调全部 100+ 底层工具，`bp.run(slug, inputs)` 可嵌套复用子工作流，`output.csv/json/text` 输出文件产物。用 `workflow_list` 查看、`workflow_get` 读取脚本源码、`workflow_write` / `workflow_update` 编写或修改 `.js` 工作流、`workflow_run` 一次跑完、`workflow_cancel` 实时停止。现场试通的步骤想沉淀为脚本，用 `workflow_record`（`action=start` 开始、`action=stop` 直接生成 `page.*` JS 代码并可加 `name` 存盘）。
