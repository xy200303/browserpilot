import type { ThemeSetting } from '../../shared/types'

let currentSetting: ThemeSetting = 'auto'
let mediaBound = false

function resolveDark(setting: ThemeSetting): boolean {
  if (setting === 'dark') return true
  if (setting === 'light') return false
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
}

function syncDom(): void {
  const dark = resolveDark(currentSetting)
  const root = document.documentElement
  root.classList.toggle('dark', dark)
  root.style.colorScheme = dark ? 'dark' : 'light'
}

export function applyTheme(setting?: ThemeSetting): void {
  currentSetting = setting === 'light' || setting === 'dark' ? setting : 'auto'
  syncDom()
  if (!mediaBound && typeof window !== 'undefined' && window.matchMedia) {
    mediaBound = true
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', () => {
      if (currentSetting === 'auto') syncDom()
    })
  }
}

const ENV_PALETTE = [
  '#2563eb', // Cobalt
  '#0d9488', // Teal
  '#7c3aed', // Violet
  '#d97706', // Amber
  '#059669', // Emerald
  '#e11d48', // Rose
  '#4f46e5', // Indigo
  '#0284c7'  // Sky
] as const

/** 为每个环境 ID 计算稳定且高辨识度的身份色点，多窗口并排时一眼区分。 */
export function envAccentColor(envId: string | undefined): string {
  if (!envId || envId === 'env-default') return ENV_PALETTE[0]
  let hash = 2166136261
  for (let i = 0; i < envId.length; i += 1) {
    hash ^= envId.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return ENV_PALETTE[Math.abs(hash) % ENV_PALETTE.length]
}
