import type { WakuRouteProps } from 'fumapress'
import { ArrowRight, ArrowUpRight, Hand, Layers, PackageCheck } from 'lucide-react'
import type { app } from '../../press.config'
import { CockpitShowcase } from '../components/CockpitShowcase'
import { DotField } from '../components/DotField'
import { Examples } from '../components/Examples'
import { PromptCommand } from '../components/PromptCommand'
import { SignalStrip } from '../components/SignalStrip'
import { agentPrompt, marketRepo, repo, version } from '../site'
import '../styles/home.css'

export default function Page({ lang }: WakuRouteProps<typeof app>) {
  const en = lang === 'en'
  const root = en ? '/en' : ''
  const guide = root + '/guide'

  const metaItems = en
    ? ['127.0.0.1 Local Only', 'Windows · macOS · Linux', '99 Atomic Tools', 'Light & Dark Cockpit UI']
    : ['纯本机 127.0.0.1', 'Windows · macOS · Linux', '99 个原子工具', '亮暗双主题 Cockpit 界面']

  const pillars = [
    {
      icon: Hand,
      href: guide + '/concepts',
      title: en ? 'Co-drive one live window' : '同窗人机共驾',
      body: en
        ? 'An electric-blue guardrail protects the page while the agent acts. Call page_handoff for 2FA or QR scans, or click Take over anytime.'
        : 'Agent 操作时自动加防误触护栏；遇扫码、短信或支付核验调 page_handoff 交给人，也可随时点「接管」拿回控制权。',
    },
    {
      icon: Layers,
      href: guide + '/interface',
      title: en ? 'Isolated login environments' : '多套隔离登录环境',
      body: en
        ? 'Each environment owns a persistent Chromium partition and window, with live per-profile HTTP/SOCKS proxy, timezone and WebRTC rules.'
        : '每套环境独享持久 Chromium 分区与独立窗口，关窗不掉登录；支持按环境实时下发 HTTP/SOCKS 代理、时区与指纹策略。',
    },
    {
      icon: PackageCheck,
      href: guide + '/plugins',
      title: en ? 'Multi-task .zip plugins' : '多任务生命周期插件',
      body: en
        ? 'Compile explored flows into TypeScript .zip bundles with tasks[], install/upgrade/uninstall hooks and persistent storage — zero LLM tokens on replay.'
        : '探路跑通后封装为 TypeScript .zip 插件包，支持子任务声明、安装升级卸载钩子与独立持久化存储，日常复跑零 Token。',
    },
  ]

  const metrics = en
    ? [
        { label: 'Warm incremental page_tree diff', value: '7.0', unit: 'ms' },
        { label: 'Two-tier search_tools schema savings', value: '-49', unit: '%' },
        { label: 'Compiled .zip plugin replay cost', value: '0', unit: 'token' },
      ]
    : [
        { label: '温热租约下增量 page_tree 读树', value: '7.0', unit: 'ms' },
        { label: '两级紧凑 search_tools 节省上下文', value: '-49', unit: '%' },
        { label: '编译为 .zip 插件后本地复跑消耗', value: '0', unit: 'Token' },
      ]

  return (
    <div className="bp-landing">
      <section className="bp-hero">
        <DotField />
        <div className="bp-container bp-hero-center">
          <a className="bp-notice" href={repo + '/releases/tag/v' + version}>
            <span className="bp-notice-tag">v{version}</span>
            <span className="bp-notice-text">
              {en
                ? 'Multi-task & full-lifecycle TS .zip plugins, low-latency token-saving engine, Cockpit UI & 99 atomic tools'
                : '多任务与完整生命周期 TS .zip 插件体系、底层自动化提速与省流引擎、全新 Cockpit 界面与 99 个原子工具'}
            </span>
            <ArrowRight size={14} aria-hidden="true" />
          </a>

          <span className="bp-hero-kicker">LOCAL MCP · SDK · MULTI-TASK TS PLUGIN ENGINE</span>

          <h1>
            {en ? (
              <>
                The browser you are signed in to,
                <br />
                now driven by your <em>agent</em>.
              </>
            ) : (
              <>
                你已经登录的浏览器，
                <br />
                <em>Agent</em> 接着用。
              </>
            )}
          </h1>

          <p className="bp-hero-sub">
            {en
              ? 'Sessions stay in isolated local environments. You sign in or pass 2FA once; your AI agent, SDK scripts and compiled .zip plugins continue in that exact same window — no second headless browser, no cookie exports, instant human takeover anytime.'
              : '登录态留在独立的本机环境里。人在窗口里完成登录或扫码，Agent、SDK 与编译好的 .zip 插件接着操作同一扇窗口——不用另起无头浏览器，不用搬运 Cookie，人随时能一键接管。'}
          </p>

          <div className="bp-cta-row">
            <a className="bp-btn-primary" href={root + '/download'}>
              {en ? `Download v${version}` : `下载桌面版 v${version}`}
              <ArrowRight size={16} />
            </a>
            <a className="bp-btn-ghost" href={guide + '/quickstart'}>
              {en ? '60s Quickstart' : '60 秒快速接入'}
            </a>
            <a className="bp-btn-ghost" href={guide + '/sdk'}>
              {en ? 'Explore SDKs' : '浏览 SDK 文档'}
            </a>
          </div>

          <PromptCommand prompt={en ? agentPrompt.en : agentPrompt.zh} en={en} />

          <ul className="bp-hero-meta">
            {metaItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>

      <SignalStrip />

      <main className="bp-container">
        <section className="bp-stage-wrap" id="demo">
          <CockpitShowcase en={en} />
        </section>

        <section className="bp-pillars" aria-label={en ? 'Core capabilities' : '核心机制'}>
          {pillars.map(({ icon: Icon, title, body, href }) => (
            <a href={href} key={href}>
              <Icon size={23} strokeWidth={1.7} />
              <h2>
                {title}
                <ArrowUpRight size={16} />
              </h2>
              <p>{body}</p>
            </a>
          ))}
        </section>

        <section className="bp-sample">
          <div>
            <span className="bp-kicker">MCP · SDK · CLI</span>
            <h2>{en ? 'Four ways to drive the same window' : '同一扇窗口，四种驱动入口'}</h2>
            <p>
              {en
                ? 'Streamable HTTP MCP (/mcp) exposes 14 core tools upfront and searches the remaining 85 on demand. Official Python, TypeScript and Go SDKs attach to /api with Playwright ergonomics.'
                : '本机 MCP（/mcp）默认暴露 14 个核心工具，其余 85 个按需两级检索；Python、TypeScript 与 Go SDK 通过 /api 直连已打开的窗口，保持类 Playwright 的编码手感。'}
            </p>
            <p>
              {en
                ? 'Author multi-task TypeScript plugins with definePlugin or schedule runs with the bundled single-binary CLI.'
                : '跑通的流程可用 definePlugin 写成多任务 .zip 插件包，或交给随安装包附带的跨平台 CLI 定时执行。'}
            </p>
            <a className="bp-link" href={guide + '/sdk'}>
              {en ? 'Explore SDK & plugin docs' : '查看 SDK 与插件开发指南'}
              <ArrowRight size={16} />
            </a>
          </div>
          <Examples />
        </section>

        <section className="bp-measure">
          <div>
            <span className="bp-kicker">{en ? 'Local Measurements' : '本机实测指标'}</span>
            <h2>{en ? 'Fast round-trips, minimal context overhead' : '低延迟往返，不撑爆大模型上下文'}</h2>
            <p>
              {en
                ? 'Measured on Windows desktop v0.24.0 over 127.0.0.1 loopback (/api) with 20s warm CDP debugger leases, main-process BGRA bitmap APCA grid rendering and single-call page_batch.'
                : '基于 Windows 桌面端 v0.24.0 本机 127.0.0.1 回环接口（/api）实测：底层启用 20 秒 CDP 温热租约、单次往返批量动作 page_batch 与主进程纯内存 BGRA 坐标网格渲染。'}
            </p>
            <a className="bp-link" href={guide + '/recipes'}>
              {en ? 'Run reproducible recipes' : '查看可复现用例与命令'}
              <ArrowRight size={16} />
            </a>
          </div>
          <dl>
            {metrics.map(({ label, value, unit }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {value} <small>{unit}</small>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <aside className="bp-boundary">
          <strong>{en ? 'Local boundary' : '运行与安全边界'}</strong>
          <p>
            {en
              ? 'MCP (/mcp) and API (/api) bind to 127.0.0.1:39221 by default with random Bearer token and Origin checks — zero cloud relay. Requires a desktop display session (or Xvfb on Linux servers).'
              : 'MCP（/mcp）与程序面（/api）默认仅监听本机 127.0.0.1:39221，强制校验随机 Bearer 令牌与 Origin 头，Cookie 与抓包零云端上传。运行需图形桌面会话（Linux 服务器需配合 Xvfb）。'}
          </p>
          <a className="bp-link" href={root + '/download'}>
            {en ? 'Platform notes' : '各平台安装说明'}
            <ArrowRight size={16} />
          </a>
        </aside>

        <footer className="bp-foot">
          <a className="bp-brand" href={root || '/'}>
            <img alt="" width="32" height="32" src="/assets/logo.svg?v=globe" />
            BrowserPilot
          </a>
          <a href={guide + '/quickstart'}>{en ? 'Quickstart' : '快速上手'}</a>
          <a href={guide + '/sdk'}>SDK</a>
          <a href={guide + '/plugins'}>{en ? 'Plugins' : '插件体系'}</a>
          <a href={guide + '/recipes'}>{en ? 'Recipes' : '实用用例'}</a>
          <a href={root + '/download'}>{en ? 'Download' : '下载'}</a>
          <a href={marketRepo}>{en ? 'Plugin Market' : '插件市场'}</a>
          <a href={repo}>GitHub</a>
          <a href="/llms.txt">llms.txt</a>
          <a href={en ? '/' : '/en'} hrefLang={en ? 'zh-CN' : 'en'}>
            {en ? '简体中文' : 'English'}
          </a>
        </footer>
      </main>
    </div>
  )
}
