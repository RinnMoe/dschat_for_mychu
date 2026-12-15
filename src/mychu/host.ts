/**
 * Native host configuration injected at document start by MyCHU.
 *
 * This module deliberately has no imports so settings and bridge code can read the
 * host state without creating initialization cycles.
 */
export type HostBridgeMode = 'full' | 'degraded' | 'none'

export type HostUserIdentity = {
  role?: string | null
  campus?: string | null
}

export type HostConfig = {
  embedded?: boolean
  bridgeMode?: HostBridgeMode
  bridgeProtocol?: number
  apiKey?: string | null
  conversationTitles?: boolean
  showBack?: boolean
  platform?: 'android' | 'other'
  theme?: 'light' | 'dark'
  themeCss?: string
  themeSeed?: string
  userIdentity?: HostUserIdentity | null
  hostTools?: string[]
  queries?: unknown[]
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

export const hostUserIdentity = (): { role: string | null; campus: string | null } => {
  const raw = hostConfig().userIdentity
  if (typeof raw !== 'object' || raw === null) {
    return { role: null, campus: null }
  }
  const role = typeof raw.role === 'string' && raw.role.trim() ? raw.role.trim() : null
  const campus = typeof raw.campus === 'string' && raw.campus.trim() ? raw.campus.trim() : null
  return { role, campus }
}

export const hostTools = (): string[] => {
  if (!isEmbedded()) {
    return []
  }
  const raw = hostConfig().hostTools
  if (!Array.isArray(raw)) {
    return []
  }
  return Array.from(
    new Set(raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim()))
  )
}
