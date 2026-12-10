/**
 * BrowserPilot Node SDK。
 *
 *   import { launch } from 'browserpilot-sdk'
 *   const bp = await launch()
 *   const page = await bp.newPage()
 *   await page.goto('https://example.com')
 */
export { launch, connect, findInstalled, BrowserPilot, Environment, DEFAULT_ENV } from './client.js'

// 按用途分组的工具入口（薄封装，底层还是 bp.call）
export { Bookmarks, Downloads, Environments, Groups, History, Net, Network, Plugins, Sessions, Settings, Tabs } from './api.js'
export type { LaunchOptions, ConnectOptions } from './client.js'
export { definePlugin } from './plugin.js'
export type {
  PluginParamType,
  PluginParam,
  PluginTargetMode,
  PluginTaskManifest,
  PluginManifest,
  PluginPage,
  PluginExecOptions,
  PluginBpApi,
  PluginStorageApi,
  PluginOutputApi,
  PluginContext,
  PluginLifecycleContext,
  PluginAfterTaskContext,
  PluginTaskHandler,
  PluginDefinition
} from './plugin.js'

export { Page } from './page.js'
export type {
  PageTarget,
  PageEventName,
  ClickOptions,
  ScreenshotOptions,
  WaitOptions,
  TreeOptions,
  BatchStep,
  BatchOptions,
  MultipartFile,
  PageFetchOptions,
  ExtractDocOptions
} from './page.js'

export { Frame } from './frame.js'
export { Locator } from './locator.js'
export type { LocatorSpec } from './locator.js'

export { Transport, readEndpoint, remoteEndpoint, normalizeApiUrl } from './transport.js'
export type { Endpoint, CallResult, ImagePart, EventRecord, EventWaitOptions, EventWaitResult } from './transport.js'

export { BrowserPilotError, ToolError, TransportError, InstallError, NotFoundError } from './errors.js'
export type { ToolPayload } from './errors.js'

export { ensureApp, locateApp, assetFor } from './install.js'
export type { AppLocation, AppSource, Asset, DownloadProgress, EnsureOptions } from './install.js'

export { mcpFile, dataHome, appDataRoot, installCandidates } from './paths.js'

export { APP_VERSION, SDK_VERSION } from './version.js'
