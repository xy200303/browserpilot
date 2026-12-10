export const zhCN = {
  hero: {
    notice: { tag: 'v0.24.0', text: '多任务与完整生命周期 TS .zip 插件体系、底层自动化提速与省流引擎、全新 Cockpit 界面与 99 个原子工具' },
    kicker: 'LOCAL MCP · SDK · MULTI-TASK TS PLUGIN ENGINE',
    title: ['你已经登录的浏览器，', 'Agent 接着用。'],
    titleMobile: ['你已经登录，', 'Agent 接着点。'],
    sub: '登录态留在独立的本机环境里。人在窗口里完成登录或扫码，Agent、SDK 与编译好的 .zip 插件接着操作同一扇窗口——不用另起无头浏览器，不用搬运 Cookie，人随时能一键接管。',
    cta: {
      download: '下载桌面版 v0.24.0',
      docs: '60 秒快速接入',
      sdk: '浏览 SDK 文档'
    },
    promptBadge: 'Agent 接入',
    promptCopy: '复制接入提示词',
    promptCopied: '已复制提示词',
    meta: ['纯本机 127.0.0.1', 'Windows · macOS · Linux', '99 个原子工具', '亮暗双主题 Cockpit 界面']
  },
  demo: {
    bar: 'BrowserPilot · 问卷星在线考试实录 · 1280 × 800',
    pill: 'env-default · control: agent',
    captionStrong: '13 秒真实任务实录：',
    caption: '打开在线试卷，Agent 逐题读题、勾选答案并提交交卷，5 题全对拿到 100 分。全程在用户面前的真实窗口里完成。',
    time: '13s · 实机录屏 · 循环播放'
  },
  stats: [
    { value: '99', label: '内置原子工具', note: '默认按需加载 14 个核心工具 + 两级紧凑检索' },
    { value: '3', label: '官方语言 SDK', note: 'Python · TypeScript · Go，类 Playwright 手感' },
    { value: '.zip', label: '多任务 TS 插件包', note: '含完整生命周期与持久化存储，重跑零 Token' },
    { value: '0', label: '云端中转与账号托管', note: 'Cookie 与抓包只留本机，关窗不掉登录' }
  ],
  bento: {
    eyebrow: '核心架构',
    title: '专为<span>人机共驾</span>设计的桌面浏览器',
    lead: '把日常浏览器、MCP 服务、多账号隔离容器与 TypeScript 插件运行时合进同一个桌面进程，解决传统自动化「登录难维护、卡死难接手、重跑费 Token」三大痛点。',
    c1: {
      tag: 'Human-in-the-Loop',
      title: '同一扇窗口，三种控制权无缝切换',
      desc: 'Agent 操作时自动盖上防误触遮罩；遇到短信、人脸或支付确认时调 page_handoff 交给人处理，目标出现后自动续跑；人点「接管」即刻切回共享控制。',
      s1: '遮罩锁定，人点「接管」随时打断',
      s2: '去遮罩留提示，等人完成核验',
      s3: '人与脚本并行操作，任务不断连'
    },
    c2: {
      tag: 'Multi-Profile & Proxy',
      title: '多套隔离环境，单环境独立代理',
      desc: '每套环境对应独立的 Chromium 持久分区与独立窗口。支持按环境实时下发 HTTP/SOCKS 代理、PAC、User-Agent、语言时区与 WebRTC 策略，互不串号。',
      e1: '直连 · 日常主力账号',
      e2: '固定代理 · 跨境后台',
      e3: 'PAC 规则 · 测试沙盒'
    },
    c3: {
      tag: 'APCA Coordinate Grid',
      title: '自适应坐标网格与整窗合成预览',
      desc: '网页截图默认叠加按背景明暗自动配色的 100px 刻度网，局部裁剪自带左上角起点角标，视觉模型读数即点，无需换算 DPR。'
    },
    c4: {
      tag: 'Multi-Task TS Plugin Engine',
      title: '多任务与完整生命周期的 TS .zip 插件',
      desc: '一个 .zip 插件可声明多项站点子任务与安装、升级、卸载、任务前后置钩子，自带升级不丢数据的独立 ctx.storage，日常重跑零大模型 Token。',
      chips: ['tasks[] 多任务套件', 'onInstall / onUninstall 钩子', 'ctx.storage 持久存储', 'plugin_record 录制工程', '四通道结果工作台']
    },
    c5: {
      tag: 'Online Docs, Fetch & Media',
      title: '在线文档提取 · 同源代发上传 · 流媒体合并',
      desc: '一键滚屏采集腾讯文档与飞书在线表格全文 Markdown；在真实登录态下分片流式上传本机大文件且零 Cookie 暴露；一条命令合并 B 站 / YouTube DASH 音视频轨。',
      chips: ['page_extract_doc 全文采集', 'page_fetch 零明文 Cookie', 'DASH 双轨自动合并', 'net_recent 免配置脱敏排障']
    },
    c6: {
      tag: 'Speed & Token-Saving Engine',
      title: '温热 CDP 提速 · 增量无障碍元素树 · 单次往返批处理',
      desc: 'MCP 默认只暴露 14 个核心工具，其余 85 个通过 search_tools 两级紧凑检索；page_tree 支持可交互节点过滤与增量 diff，page_batch 单次往返跑完连续动作，定位器内置 MutationObserver 零轮询唤醒。',
      chips: ['page_tree 增量无障碍树', 'page_batch 单次往返批处理', 'Shadow DOM / OOPIF 穿透', 'download_manage 预约落盘', '20s 温热 CDP 租约']
    }
  },
  workbench: {
    eyebrow: '四种驱动入口',
    title: '无论用 Agent 对话还是写代码，<span>连的都是同一扇窗口</span>',
    lead: '不用在「给 AI 用」和「自己写脚本」之间二选一。MCP、三语言 SDK 与跨平台 CLI 共享同一套本机端点与 99 个底层原子工具。',
    copy: '复制',
    copied: '已复制',
    install: '快速开始'
  },
  how: {
    eyebrow: '自动化沉淀',
    title: '从临时一句话，<span>到可分发的 .zip 插件包</span>',
    lead: '一次性探索交给大模型规划，定型后的高频任务编译为标准 TypeScript 插件零成本复跑。'
  },
  steps: [
    {
      n: '01',
      title: '人在环境窗口里登录一次',
      desc: '新建或打开一套环境，像用普通浏览器一样登录站点。登录态持久保存在本机分区，关掉窗口也不会清掉。',
      src: '/shots/settings.png',
      alt: 'BrowserPilot 设置与隔离环境管理界面'
    },
    {
      n: '02',
      title: 'Agent 或 SDK 接手执行并留证',
      desc: '通过一句话提示词接上 Claude Code / Cursor，或运行 Python / TS / Go 脚本。操作中遮罩提示，失败自动附带现场截图。',
      src: '/shots/agent-mask.png',
      alt: 'Agent 正在操作浏览器的电光蓝护栏与随时接管悬浮舱'
    },
    {
      n: '03',
      title: '编译为 .zip 插件，站点匹配一键即跑',
      desc: '打包为标准 .zip 插件（支持 matches 网址自动挂载与可中断引擎），点击地址栏插件面板即可执行并内联预览表格、文件与日志。',
      src: '/shots/workflow.png',
      alt: '当前页匹配插件快捷面板与四通道结果工作台'
    }
  ],
  compareSection: {
    eyebrow: '方案对照',
    title: '它和手写 Playwright、普通 MCP 扩展<span>有什么区别</span>',
    lead: '不同工具适合不同场景：无界面的 CI 服务器回归测试用 Playwright；本机带登录态、要和人配合的日常任务用 BrowserPilot。',
    hint: '左右滑动查看完整对照表',
    head: ['对比项', '手写 Playwright / Puppeteer', '浏览器扩展类 MCP', '传统桌面 RPA', 'BrowserPilot']
  },
  compare: [
    {
      scene: '登录态维护',
      hand: '需手动导出导入 storageState，风控刷新后易失效。',
      ext: '复用当前浏览器，但多账号容易串 Cookie。',
      rpa: '绑定桌面会话，多环境切换配置繁琐。',
      bp: '每套环境独立 persist 分区与独立代理，关窗不掉登录，多账号天然隔离。'
    },
    {
      scene: '人工介入与接管',
      hand: '脚本运行中难以平滑交接，遇短信或扫码常直接中断。',
      ext: '无明确控制锁，人与 AI 同时点容易互相顶掉焦点。',
      rpa: '通常需暂停整个流程再手动重跑。',
      bp: '内置遮罩锁、一键「接管」与 page_handoff 交接等待，核验完自动续跑。'
    },
    {
      scene: '重复执行成本',
      hand: '零模型成本，但前期编写与改版维护成本高。',
      ext: '每次跑都要让大模型逐步推理，耗时长且费 Token。',
      rpa: '固定流程零 Token，但桌面席位授权昂贵。',
      bp: '首次让 Agent 探路，沉淀为 TS 编译 .zip 插件后主进程直接运行，零 Token 极速复跑。'
    },
    {
      scene: '编程与生态接入',
      hand: '优秀的多语言代码库，但无开箱即用 MCP。',
      ext: '仅限 MCP 工具调用，缺少多语言编程 SDK。',
      rpa: '封闭私有编辑器，难与现代代码栈集成。',
      bp: '同时提供本机 MCP、Python / TS / Go 类 Playwright SDK、TS 插件模板与跨平台 CLI。'
    }
  ],
  gallery: {
    eyebrow: '界面与技术规格',
    title: '干净克制的 Cockpit 界面，<span>透明可查的本机架构</span>',
    lead: '所有内置面板均在同一扇窗口内完成，不后台常驻多余服务，所有数据落盘位置清晰可备份。',
    shots: [
      { src: '/shots/tasks.png', title: '插件中心与 .zip 拖拽安装', desc: '浏览线上插件目录或直接拖入本机编译好的 .zip 插件包，按 manifest 参数自动生成运行表单并支持一键复制 Agent 调用提示词。' },
      { src: '/shots/run-detail.png', title: '四通道结果工作台与运行记录', desc: '每次插件运行自动汇聚结构化表格与数值、CSV / 图片文件内联预览、步骤打印日志及失败现场截图。' },
      { src: '/shots/workflow.png', title: '当前页匹配插件快捷面板', desc: '像浏览器扩展一样按 matches 网址规则自动筛选当前站点的可用插件，零参数插件原地一键执行并实时停止。' }
    ],
    specs: [
      { k: '当前版本与平台', v: 'v0.24.0 · 支持 Windows x64、macOS Apple Silicon (arm64)、Linux x64' },
      { k: '技术底座', v: 'Electron 45 · Chromium · React 19 · Tailwind v4 · TypeScript 5 · Chrome DevTools Protocol' },
      { k: '安全边界', v: 'MCP (/mcp) 与程序面 (/api) 默认仅监听 127.0.0.1，强制校验随机 Bearer 令牌与 Origin 头' },
      { k: '资源调度', v: '后台标签自动节流与闲置休眠（默认活跃上限 4），无头窗口并发上限可在设置调整' },
      { k: '本机数据目录', v: 'Windows 位于 %APPDATA%\\BrowserPilot，macOS 位于 ~/Library/Application Support/BrowserPilot，整目录拷贝即可备份' },
      { k: '安装包与源码说明', v: '源码公开可读（仓库暂未附开源 LICENSE，再分发需作者授权）；安装包未做商业代码签名' }
    ]
  },
  faqSection: {
    eyebrow: '常见问题',
    title: '接入前最常问的 6 个问题'
  },
  faqs: [
    {
      q: 'Agent 会不会自己误点付款、删除或发布按钮？',
      a: '默认调用点击工具会直接执行。涉及资金、删除、公开发布等敏感页面，建议在提示词或插件代码里调用 page_handoff：到达该步时遮罩自动收起并置顶提醒，由人核对完成后再继续。'
    },
    {
      q: '用 Python / Node / Go SDK 时，需要额外下载一个 Chromium 吗？',
      a: '不需要。SDK 优先连接你本机正在运行或已安装的 BrowserPilot 桌面端，直接复用里面的登录态与环境分区；只有在全新机器上完全没装桌面端时，才会按需拉取对应版本的发布包。'
    },
    {
      q: '99 个工具全挂进 MCP 会不会把大模型上下文撑爆？',
      a: '不会。BrowserPilot 默认启用「按需检索（search）」模式，初始只向客户端暴露 14 个核心工具，search_tools 关键词查询先返回紧凑参数摘要、按名称再取完整 Schema；加上 page_tree 增量 diff 与 page_batch 批量执行，单次任务的上下文开销极低。'
    },
    {
      q: '能不能部署在没有桌面的 Linux 云服务器上？',
      a: '它定位是桌面人机协作浏览器，运行需要图形会话（所谓无头模式只是隐藏窗口，底层仍是完整桌面 Chromium）。若要在 Linux 服务器运行，需要配合 Xvfb 虚拟显示与远程桌面完成首次登录。'
    },
    {
      q: '同一网站需要同时跑多个账号，怎么避免串 Cookie？',
      a: '每个账号建一套独立环境（env_create），每套环境拥有完全隔离的存储分区，还能通过 network_set 单独绑定不同的代理 IP、时区和 User-Agent。'
    },
    {
      q: 'Windows 或 macOS 首次安装提示「未知发布者 / 已损坏」怎么办？',
      a: '因为当前个人发布包暂未购买商业代码签名证书。Windows 在 SmartScreen 弹窗点「更多信息 → 仍要运行」；macOS 拖入应用程序后执行一次 xattr -cr /Applications/BrowserPilot.app 即可正常打开。'
    }
  ],
  final: {
    title: '装好桌面端，<span>把重复的网页活交给它</span>',
    sub: '打开一次 BrowserPilot，复制提示词发给你的 Agent，或者用三行 SDK 代码连上已经登录的窗口。',
    download: '下载最新版 v0.24.0',
    docs: '阅读快速上手',
    footnote: '本机运行 · 零云端上传 · 支持 Windows / macOS / Linux · © 2026 BrowserPilot'
  }
} as const
