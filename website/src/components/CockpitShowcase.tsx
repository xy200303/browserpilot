'use client'

import { useState } from 'react'

type ViewItem = {
  id: string
  label: string
  barTitle: string
  meta: string
  captionStrong: string
  caption: string
  video?: { src: string; poster: string }
  image?: { src: string; alt: string }
}

export function CockpitShowcase({ en }: { en: boolean }) {
  const items: ViewItem[] = en
    ? [
        {
          id: 'live',
          label: '10s Live Run',
          barTitle: 'BrowserPilot · Live Online Exam Run · 1280 × 800',
          meta: 'env-default · control: agent',
          captionStrong: '10-second recorded run: ',
          caption:
            'opening a live online quiz, reading each question, selecting answers and submitting — 5/5 correct, 100 points, inside the real desktop window.',
          video: { src: '/demos/run.mp4?v=024', poster: '/demos/run-poster.jpg?v=024' },
        },
        {
          id: 'mask',
          label: 'Takeover Guardrail',
          barTitle: 'BrowserPilot · Co-Driving Overlay · 1280 × 800',
          meta: 'control: agent ⇄ shared',
          captionStrong: 'Live co-driving lock: ',
          caption:
            'an electric-blue guardrail protects focus while the agent acts. Click Take over anytime to switch back to shared control without dropping the session.',
          image: { src: '/shots/agent-mask.png', alt: 'BrowserPilot agent guardrail and takeover bar' },
        },
        {
          id: 'quick',
          label: 'Site-Matched Plugins',
          barTitle: 'BrowserPilot · Address-Bar Plugin Popover · 1280 × 800',
          meta: 'matches: url pattern',
          captionStrong: 'Zero-token replay: ',
          caption:
            'tasks declared in manifest.json automatically surface in the address-bar quick panel when the active tab URL matches.',
          image: { src: '/shots/workflow.png', alt: 'Site-matched multi-task plugin quick panel' },
        },
        {
          id: 'workbench',
          label: 'Result Workbench',
          barTitle: 'BrowserPilot · 4-Channel ResultWorkbench · 1280 × 800',
          meta: 'tables · files · logs · json',
          captionStrong: 'Structured audit trail: ',
          caption:
            'every plugin task execution collects 2D tables, inline CSV/image previews, console traces and failure screenshots.',
          image: { src: '/shots/run-detail.png', alt: '4-channel ResultWorkbench view' },
        },
      ]
    : [
        {
          id: 'live',
          label: '10 秒实机录屏',
          barTitle: 'BrowserPilot · 问卷星在线考试实录 · 1280 × 800',
          meta: 'env-default · control: agent',
          captionStrong: '10 秒真实任务实录：',
          caption:
            '打开在线试卷，Agent 逐题读题、勾选答案并提交交卷，5 题全对拿到 100 分。全程在用户面前的真实桌面窗口里完成。',
          video: { src: '/demos/run.mp4?v=024', poster: '/demos/run-poster.jpg?v=024' },
        },
        {
          id: 'mask',
          label: '控屏护栏与接管',
          barTitle: 'BrowserPilot · 人机共驾控屏护栏 · 1280 × 800',
          meta: 'control: agent ⇄ shared',
          captionStrong: '同窗人机共驾：',
          caption:
            'Agent 操作时页面覆盖防误触电光蓝护栏与悬浮舱；人点「接管」即刻切回共享控制，任务连接不断开。',
          image: { src: '/shots/agent-mask.png', alt: 'BrowserPilot 控屏护栏与随时接管悬浮舱' },
        },
        {
          id: 'quick',
          label: '站点子任务面板',
          barTitle: 'BrowserPilot · 当前页匹配插件快捷面板 · 1280 × 800',
          meta: 'matches 网址自动挂载',
          captionStrong: '站点自动挂载：',
          caption:
            '多任务 .zip 插件按当前网页 URL 自动筛选匹配的子任务，零参任务一键执行，运行中随时可中断。',
          image: { src: '/shots/workflow.png', alt: '地址栏当前页匹配插件快捷面板' },
        },
        {
          id: 'workbench',
          label: '四通道结果工作台',
          barTitle: 'BrowserPilot · 四通道运行结果工作台 · 1280 × 800',
          meta: '表格 · 产物预览 · 日志 · JSON',
          captionStrong: '四通道输出留档：',
          caption:
            '每次子任务运行自动归集二维表格与数值指标、CSV/图片原地预览、打印轨迹与失败现场截图。',
          image: { src: '/shots/run-detail.png', alt: '插件运行详情与四通道结果工作台' },
        },
      ]

  const [activeId, setActiveId] = useState('live')
  const current = items.find((i) => i.id === activeId) ?? items[0]!

  return (
    <div className="bp-stage">
      <div className="bp-stage-chrome">
        <div className="bp-stage-title">
          <span className="bp-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="bp-stage-bar-text">{current.barTitle}</span>
        </div>

        <div className="bp-stage-tabs" role="tablist" aria-label={en ? 'Cockpit previews' : '桌面端实机画面'}>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={current.id === item.id}
              className={current.id === item.id ? 'is-active' : undefined}
              onClick={() => setActiveId(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <span className="bp-stage-pill">{current.meta}</span>
      </div>

      <div className="bp-stage-frame">
        {current.video ? (
          <video
            key={current.video.src}
            src={current.video.src}
            poster={current.video.poster}
            autoPlay
            loop
            muted
            playsInline
            controls
          />
        ) : current.image ? (
          <img key={current.image.src} src={current.image.src} alt={current.image.alt} loading="lazy" />
        ) : null}
      </div>

      <p className="bp-stage-caption">
        <strong>{current.captionStrong}</strong>
        {current.caption}
      </p>
    </div>
  )
}
