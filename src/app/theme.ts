import { useSyncExternalStore } from 'react'
import { useSettings, type ThemePreference } from '../services/settings.js'
import { hostConfig, isEmbedded } from '../mychu/host.js'
import { applyMaterialTheme } from './materialTheme.js'

export type Theme = 'light' | 'dark'

declare global {
  interface Window {
    __MYCHU_THEME__?: {
      apply: (theme: Theme, themeCss?: string) => void
    }
  }
}

const query = window.matchMedia('(prefers-color-scheme: dark)')
let fixedTheme: Theme | undefined
let hostTheme: Theme | undefined
const hostThemeListeners = new Set<() => void>()

const subscribeOsTheme = (listener: () => void) => {
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}

const subscribeHostTheme = (listener: () => void) => {
  hostThemeListeners.add(listener)
  return () => {
    hostThemeListeners.delete(listener)
  }
}

const getOsTheme = (): Theme => (query.matches ? 'dark' : 'light')
const getHostTheme = (): Theme | undefined => hostTheme

const resolveTheme = (preference: ThemePreference, osTheme: Theme): Theme =>
  preference === 'system' ? osTheme : preference

/** 当前实际生效的深浅色：宿主显式主题或手动选择优先，「跟随系统」时取系统设置 */
export const useTheme = (): Theme => {
  const preference = useSettings((state) => state.themePreference)
  const osTheme = useSyncExternalStore(subscribeOsTheme, getOsTheme)
  const embeddedTheme = useSyncExternalStore(subscribeHostTheme, getHostTheme)
  return fixedTheme ?? embeddedTheme ?? resolveTheme(preference, osTheme)
}

const syncPageBackground = () => {
  const backgroundColor = getComputedStyle(document.body).backgroundColor
  document.documentElement.style.backgroundColor = backgroundColor
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', backgroundColor)
}

/** 同步页面主题、根画布背景和支持 theme-color 的浏览器栏。 */
const applyTheme = (theme: Theme, colors?: Record<string, string>) => {
  const body = document.body
  // 主题切换帧禁用过渡，使页面颜色同步更新
  body.classList.add('change-theme')
  if (theme === 'dark') {
    body.setAttribute('data-ds-dark-theme', 'dark')
  } else {
    body.removeAttribute('data-ds-dark-theme')
  }
  document.documentElement.style.colorScheme = theme
  const hostStyle = document.getElementById(HOST_THEME_STYLE_ID) as HTMLStyleElement | null
  applyMaterialTheme(theme, hostStyle?.sheet, hostConfig().themeSeed, colors)
  // 首次背景色同步在样式表加载完成后执行，适配 WebKit 的 defer 脚本执行顺序。
  if (document.readyState === 'complete') {
    syncPageBackground()
  }
  setTimeout(() => {
    body.classList.remove('change-theme')
  }, 0)
}

let appliedTheme: Theme | null = null

const HOST_THEME_STYLE_ID = 'mychu-host-theme'

/** 宿主注入的 Material 3 色板；只覆盖语义变量，不改布局。 */
const applyHostTheme = (css = hostConfig().themeCss) => {
  if (!css) {
    return
  }
  let style = document.getElementById(HOST_THEME_STYLE_ID) as HTMLStyleElement | null
  if (!style) {
    style = document.createElement('style')
    style.id = HOST_THEME_STYLE_ID
    document.head.appendChild(style)
  }
  style.textContent = css
}

const syncTheme = () => {
  const theme = hostTheme ?? resolveTheme(useSettings.getState().themePreference, getOsTheme())
  if (theme !== appliedTheme) {
    appliedTheme = theme
    applyTheme(theme)
  }
}

/** 首屏渲染前同步应用一次，之后随主题设置与系统深浅色变化更新 */
export const setupTheme = (snapshot?: { theme: Theme; colors?: Record<string, string> }) => {
  if (snapshot) {
    fixedTheme = snapshot.theme
    applyTheme(snapshot.theme, snapshot.colors)
    return
  }
  if (isEmbedded()) {
    document.body.setAttribute('data-mychu-embedded', 'true')
    const initial = hostConfig().theme
    if (initial === 'light' || initial === 'dark') {
      hostTheme = initial
    }
    window.__MYCHU_THEME__ = {
      apply: (theme, themeCss) => {
        if (themeCss) {
          applyHostTheme(themeCss)
        }
        hostTheme = theme
        appliedTheme = theme
        applyTheme(theme)
        hostThemeListeners.forEach((listener) => listener())
      },
    }
  }
  applyHostTheme()
  syncTheme()
  if (document.readyState !== 'complete') {
    window.addEventListener('load', syncPageBackground, { once: true })
  }
  query.addEventListener('change', syncTheme)
  useSettings.subscribe(syncTheme)
}
