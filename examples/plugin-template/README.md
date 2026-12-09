# BrowserPilot 标准 TypeScript 插件工程模板

BrowserPilot 采用统一的 **编译后 `.zip` 插件包** 架构（与 Chrome `.crx` 浏览器扩展区分开）。源码侧是标准的 TypeScript / npm 项目，构建后产出只读 `.zip` 包安装进 BrowserPilot 运行。

## 目录结构

```text
plugin-template/
├── package.json        # 标准 npm 配置，可自由安装纯 JS / WASM 第三方依赖
├── tsconfig.json       # 标准 TypeScript 配置（引用 browserpilot 导出类型）
├── manifest.json       # 插件声明：slug, name, version, matches, targetMode, params
├── src/
│   └── index.ts        # 插件执行入口：export default async function run(ctx)
├── assets/             # （可选）随包附带的模型权重、静态模板、辅助脚本等
└── scripts/
    └── build.mjs       # 调用 esbuild 内联编译 dist/index.js 并打包 dist/<slug>.zip
```

## 编译与安装

```bash
npm install
npm run build
# 产出 dist/page-title.zip 后安装或热更新到正在运行的 BrowserPilot：
browserpilot call plugin_install --json '{"path":"/abs/path/to/dist/page-title.zip"}'
```
