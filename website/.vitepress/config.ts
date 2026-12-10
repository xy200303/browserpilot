import { defineConfig } from 'vitepress'

const APP_VERSION = '0.24.0'
const SITE_ORIGIN = 'https://browser.xyun.dev'
const BASE = '/'
const SITE_URL = `${SITE_ORIGIN}${BASE}`
const SITE_NAME = 'BrowserPilot'
const SITE_DESC =
  'BrowserPilot 是给 Agent 与自动化脚本用的本机桌面浏览器：一套环境一套独立登录态，支持本机 MCP、Python / TypeScript / Go SDK、TS 编译 .zip 插件与随时人工接管。'
const OG_IMAGE = `${SITE_URL}og-image.png`

const softwareJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: SITE_NAME,
  alternateName: 'BrowserPilot 浏览器',
  description: SITE_DESC,
  url: SITE_URL,
  downloadUrl: 'https://github.com/xy200303/browserpilot/releases/latest',
  softwareVersion: APP_VERSION,
  applicationCategory: 'DeveloperApplication',
  applicationSubCategory: 'Browser Automation',
  operatingSystem: 'Windows, macOS, Linux',
  inLanguage: 'zh-CN',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'CNY' },
  author: { '@type': 'Person', name: 'xy200303', url: 'https://github.com/xy200303' },
  keywords:
    '浏览器自动化,AI Agent,MCP,Playwright SDK,Python SDK,TypeScript SDK,Go SDK,TS插件,CDP,登录态,人机协作,BrowserPilot',
  featureList:
    '同窗口人机共驾,多套隔离环境与独立代理,99个本机原子工具,Python/Node/Go三语言SDK,多任务与完整生命周期TypeScript.zip插件引擎,在线文档全文提取与同源代发上传,主进程APCA坐标网格截图,全平台流媒体合并'
}

const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE_NAME,
  url: SITE_URL,
  inLanguage: 'zh-CN',
  description: SITE_DESC
}

export default defineConfig({
  lang: 'zh-CN',
  title: SITE_NAME,
  titleTemplate: ':title | BrowserPilot',
  description: SITE_DESC,
  appearance: true,
  base: BASE,
  srcExclude: ['README.md'],
  lastUpdated: true,
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${BASE}favicon.svg` }],
    ['link', { rel: 'icon', type: 'image/png', sizes: '32x32', href: `${BASE}favicon-32.png` }],
    ['link', { rel: 'apple-touch-icon', href: `${BASE}apple-touch-icon.png` }],
    ['link', { rel: 'stylesheet', href: `${BASE}fonts/noto/noto-sans-sc.css` }],
    ['link', { rel: 'stylesheet', href: `${BASE}fonts/mono/jetbrains-mono.css` }],
    ['meta', { name: 'keywords', content: 'BrowserPilot,浏览器自动化,AI Agent,MCP,SDK,Python,TypeScript,Go,插件,CDP,登录态,人机协作,Electron' }],
    ['meta', { name: 'author', content: 'xy200303' }],
    ['meta', { name: 'robots', content: 'index, follow, max-image-preview:large, max-snippet:-1' }],
    ['meta', { name: 'theme-color', content: '#ffffff', media: '(prefers-color-scheme: light)' }],
    ['meta', { name: 'theme-color', content: '#090c12', media: '(prefers-color-scheme: dark)' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: SITE_NAME }],
    ['meta', { property: 'og:locale', content: 'zh_CN' }],
    ['meta', { property: 'og:title', content: 'BrowserPilot — 你已经登录的浏览器，Agent 接着用' }],
    ['meta', { property: 'og:description', content: SITE_DESC }],
    ['meta', { property: 'og:url', content: SITE_URL }],
    ['meta', { property: 'og:image', content: OG_IMAGE }],
    ['meta', { property: 'og:image:width', content: '1200' }],
    ['meta', { property: 'og:image:height', content: '630' }],
    ['meta', { property: 'og:image:alt', content: 'BrowserPilot — 给 Agent 用的本机浏览器' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:title', content: 'BrowserPilot — 你已经登录的浏览器，Agent 接着用' }],
    ['meta', { name: 'twitter:description', content: SITE_DESC }],
    ['meta', { name: 'twitter:image', content: OG_IMAGE }],
    ['script', { type: 'application/ld+json' }, JSON.stringify(softwareJsonLd)],
    ['script', { type: 'application/ld+json' }, JSON.stringify(websiteJsonLd)]
  ],
  transformHead({ pageData }) {
    const rel = pageData.relativePath.replace(/index\.md$/, '').replace(/\.md$/, '.html')
    const canonical = `${SITE_URL}${rel}`
    const head: [string, Record<string, string>][] = [['link', { rel: 'canonical', href: canonical }]]
    if (pageData.frontmatter.description) {
      head.push(['meta', { property: 'og:url', content: canonical }])
    }
    return head
  },
  locales: {
    root: { label: '简体中文', lang: 'zh-CN' },
    en: {
      label: 'English',
      lang: 'en-US',
      link: '/en/',
      themeConfig: {
        nav: [
          { text: 'Home', link: '/en/' },
          { text: 'Quickstart', link: '/en/guide/quickstart' },
          { text: 'SDK', link: '/en/guide/sdk' },
          { text: 'Download', link: '/en/download' }
        ],
        sidebar: {
          '/en/guide/': [
            {
              text: 'Getting Started',
              items: [
                { text: 'Quickstart (MCP & CLI)', link: '/en/guide/quickstart' },
                { text: 'Python / TS / Go SDK', link: '/en/guide/sdk' },
                { text: 'Core Concepts', link: '/en/guide/concepts' },
                { text: 'Interface Overview', link: '/en/guide/interface' }
              ]
            },
            {
              text: 'Guides & Reference',
              items: [
                { text: 'Copyable Recipes', link: '/en/guide/recipes' },
                { text: 'Troubleshooting & Data', link: '/en/guide/troubleshooting' },
                { text: 'Download & Install', link: '/en/download' }
              ]
            }
          ]
        },
        outline: { label: 'On this page' },
        docFooter: { prev: 'Previous', next: 'Next' },
        lastUpdated: { text: 'Updated' },
        darkModeSwitchLabel: 'Theme',
        footer: {
          message:
            '<a href="https://github.com/xy200303/browserpilot">GitHub</a> · <a href="https://github.com/xy200303/browserpilot-market">Plugin Market</a> · <a href="https://github.com/xy200303/browserpilot/releases">Releases</a> · <a href="https://github.com/xy200303/browserpilot/issues">Issues</a>',
          copyright: `Copyright © 2026 ${SITE_NAME} · v${APP_VERSION}`
        }
      }
    }
  },
  themeConfig: {
    logo: '/logo.svg',
    nav: [
      { text: '首页', link: '/' },
      { text: '快速上手', link: '/guide/quickstart' },
      { text: 'SDK', link: '/guide/sdk' },
      { text: '下载', link: '/download' }
    ],
    sidebar: {
      '/guide/': [
        {
          text: '开始使用',
          items: [
            { text: '快速上手（MCP 与 CLI）', link: '/guide/quickstart' },
            { text: 'Python / TS / Go SDK', link: '/guide/sdk' },
            { text: '核心概念', link: '/guide/concepts' },
            { text: '界面一览', link: '/guide/interface' }
          ]
        },
        {
          text: '实战与排错',
          items: [
            { text: '可复制用例', link: '/guide/recipes' },
            { text: '常见失败与数据位置', link: '/guide/troubleshooting' }
          ]
        },
        {
          text: '安装与备份',
          items: [{ text: '下载与数据目录', link: '/download' }]
        }
      ]
    },
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: 'https://github.com/xy200303/browserpilot' }],
    outline: { label: '本页目录' },
    docFooter: { prev: '上一页', next: '下一页' },
    lastUpdated: { text: '最后更新' },
    darkModeSwitchLabel: '外观',
    lightModeSwitchTitle: '切换到浅色模式',
    darkModeSwitchTitle: '切换到深色模式',
    footer: {
      message:
        '<a href="https://github.com/xy200303/browserpilot">GitHub</a> · <a href="https://github.com/xy200303/browserpilot-market">插件市场</a> · <a href="https://github.com/xy200303/browserpilot/releases">更新日志</a> · <a href="https://github.com/xy200303/browserpilot/issues">问题反馈</a>',
      copyright: `Copyright © 2026 ${SITE_NAME} · v${APP_VERSION}`
    }
  }
})
