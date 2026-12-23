# BrowserPilot 官网

[browser.xyun.dev](https://browser.xyun.dev) 基于 Fumapress 独立版构建（Waku、React 19、TypeScript、Tailwind CSS v4 与 Vite），文档页使用 Fumadocs UI 的 Spacious 布局。开发环境与 CI 建议使用 Node.js 24。

```sh
cd website
npm ci
npm run dev
```

## 目录与内容维护

- 首页由中英文共用，位于 [src/pages/index.tsx](src/pages/index.tsx)，样式见 [src/styles/home.css](src/styles/home.css)；全局色阶、字体与品牌样式见 [src/app.css](src/app.css)；版本号与公共地址集中在 [src/site.ts](src/site.ts)。
- 文档位于 [src/content/docs/](src/content/docs/)：中文使用默认文件名（如 `guide/sdk.mdx`），英文使用同目录 `.en.md` / `.en.mdx`（如 `guide/sdk.en.mdx`，对应 `/en/guide/sdk`）。
- 侧边栏分组配置在 [meta.json](src/content/docs/meta.json) 与 [meta.en.json](src/content/docs/meta.en.json)，顶栏导航、语言切换与 `Ctrl K` 全文检索配置在 [press.config.tsx](press.config.tsx)。

## 构建与校验

```sh
npm run build
npm run preview
```

`npm run build` 会依次执行 TypeScript 类型检查、Fumapress 静态渲染、[prepare-site.mjs](scripts/prepare-site.mjs)（生成双语 `llms.txt` / `llms-full.txt` 并补充兼容旧链接的 `.html` 入口）以及 [check-site.mjs](scripts/check-site.mjs)（校验双语页面配对、canonical、`hreflang`、JSON-LD、搜索索引与导出 Markdown）。部署产物位于 `website/dist/public/`。
