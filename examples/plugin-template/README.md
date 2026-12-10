# BrowserPilot 标准 TypeScript 插件工程模板（多任务 + 完整生命周期）

BrowserPilot 采用统一的**编译后 `.zip` 插件包**架构（与 Chrome `.crx` 浏览器扩展区分开）。一个插件对应某个站点或业务域（如微信公众号助手、网页信息工具箱），可在 `manifest.json` 的 `tasks` 中声明多项子任务，并在 `src/index.ts` 中通过 `definePlugin` 定义安装、升级、卸载与任务前后置钩子。

## 目录结构

```text
plugin-template/
├── package.json        # 标准 npm 配置，可自由安装纯 JS / WASM 第三方依赖
├── tsconfig.json       # 标准 TypeScript 配置（引用 browserpilot-sdk/plugin 类型）
├── manifest.json       # 插件声明：slug, name, version, defaultTask, tasks[]
├── src/
│   └── index.ts        # definePlugin({ onInstall, onUpgrade, onUninstall, beforeTask, afterTask, tasks })
├── assets/             # （可选）随包附带的模型权重、静态模板、辅助脚本等
└── scripts/
    └── build.mjs       # 调用 esbuild 内联编译 dist/index.js 并打包 dist/<slug>.zip
```

## 生命周期与持久化数据

- `onInstall` / `onUpgrade`：在 `plugin_install` 时以事务方式运行；若钩子抛错，安装会自动回滚到旧版本。
- `onUninstall`：在 `plugin_delete` 卸载前运行（最长 10 秒），用于清理外部临时资源或打印摘要。
- `beforeTask` / `afterTask`：在每次子任务执行前后触发，适合统一检查登录态或记录统计。
- `ctx.dataDir` 与 `ctx.storage`：指向独立于插件代码目录的 `userData/plugin-data/<slug>`，热更新 `.zip` 时数据不会丢失；卸载时自动清理（传 `keepData: true` 可保留）。

## 编译、安装与按任务执行

```bash
npm install
npm run build
# 安装或热更新到正在运行的 BrowserPilot：
browserpilot call plugin_install --json '{"path":"/abs/path/to/dist/page-title.zip"}'
# 执行指定子任务（支持 task 参数或 slug/taskId 简写）：
browserpilot call plugin_run --plugin page-title --task extract-links --json '{"inputs":{"keyword":"docs"}}'
```
