import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { applyLanguage } from './i18n'
import { applyTheme } from './theme'
import { TooltipProvider } from './components/ui/tooltip'
import './index.css'

const layer = new URLSearchParams(window.location.search).get('layer')
if (layer === 'popup') document.documentElement.classList.add('popup')
if (layer === 'rail') document.documentElement.classList.add('rail')
if (layer === 'market' || layer === 'settings') document.documentElement.classList.add('page')

// 每个图层（主界面、popup、rail、市场、设置）都是独立的渲染入口，
// 语言要在入口统一应用，不能只靠 App.tsx，否则弹层永远停在系统语言。
applyTheme('auto')

if (window.browser) {
  void window.browser.getState().then((state) => {
    applyLanguage(state?.settings.language)
    applyTheme(state?.settings.theme)
  })
  const offState = window.browser.onState((state) => {
    applyLanguage(state?.settings.language)
    applyTheme(state?.settings.theme)
  })
  const offGrid = !layer
    ? window.browser.onGridRender((request) => {
        void (async () => {
          let png = request.png
          try {
            const { drawGrid } = await import('./lib/grid')
            png = await drawGrid(request.png, request.options)
          } catch {
            /* 合成失败就回原图，不要卡住主进程 */
          }
          window.browser.sendGridResult(request.id, png)
        })()
      })
    : () => undefined
  import.meta.hot?.dispose(() => {
    offState()
    offGrid()
  })
}

// 各图层按需加载：弹层和侧栏不再连带解析主界面代码，主界面也不提前解析市场/设置
const Root =
  layer === 'popup'
    ? lazy(() => import('./Popup').then((mod) => ({ default: mod.PopupApp })))
    : layer === 'rail'
      ? lazy(() => import('./Rail').then((mod) => ({ default: mod.RailApp })))
      : layer === 'market'
        ? lazy(() => import('./MarketPage').then((mod) => ({ default: mod.MarketPage })))
        : layer === 'settings'
          ? lazy(() => import('./Settings').then((mod) => ({ default: mod.SettingsPage })))
          : lazy(() => import('./App').then((mod) => ({ default: mod.App })))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider delayDuration={400}>
      <Suspense fallback={null}>
        <Root />
      </Suspense>
    </TooltipProvider>
  </StrictMode>
)
