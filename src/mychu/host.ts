/**
 * Native host configuration injected at document start by MyCHU.
 *
 * This module deliberately has no imports so settings and bridge code can read the
 * host state without creating initialization cycles.
 */
export type HostBridgeMode = 'full' | 'degraded' | 'none'

export type HostConfig = {
  embedded?: boolean
  bridgeMode?: HostBridgeMode
  bridgeProtocol?: number
  apiKey?: string | null
  interactiveRepliesEnabled?: boolean
  showBack?: boolean
  platform?: 'android' | 'other'
  theme?: 'light' | 'dark'
  themeCss?: string
  themeSeed?: string
}

export const hostConfig = (): HostConfig => {
  if (typeof globalThis === 'undefined') {
    return {}
  }
  const value = (globalThis as { __MYCHU__?: unknown }).__MYCHU__
  return typeof value === 'object' && value !== null ? (value as HostConfig) : {}
}

export const isEmbedded = (): boolean => hostConfig().embedded === true

/** 浏览器默认预览 MyCHU 界面，宿主能力仍由原生配置决定。 */
export const usesMyChuLayout = (): boolean =>
  isEmbedded() || new URLSearchParams(window.location.search).get('view') !== 'standalone'

export const hostApiKey = (): string | null => {
  const value = hostConfig().apiKey
  return typeof value === 'string' && value.trim() ? value.trim() : null
}
