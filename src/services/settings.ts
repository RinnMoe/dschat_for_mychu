import { create } from 'zustand'
import type { TtsVoice } from './api/speech.js'
import { DEFAULT_REASONING_EFFORT, type ReasoningEffort } from './api/types.js'
import { hostApiKey, hostConfig, isEmbedded } from '../mychu/host.js'
import { normalizeLocation, type UserLocation } from './location.js'

export type Locale = 'zh-CN' | 'en-US'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'
export type ReasoningMode = 'off' | ReasoningEffort

/** 本机设置，存 localStorage：API Key、语言、主题、位置、朗读音色、深度思考与智能搜索开关、侧边栏收起状态 */
type Settings = {
  apiKey: string | null
  locale: Locale
  themePreference: ThemePreference
  location: UserLocation | null
  ttsVoice: TtsVoice
  reasoningMode: ReasoningMode
  search: boolean
  conversationTitles: boolean
  siderCollapsed: boolean
}

const KEYS = {
  apiKey: 'chat-demo:api-key',
  locale: 'chat-demo:locale',
  location: 'chat-demo:location',
  themePreference: 'chat-demo:theme-preference',
  ttsVoice: 'chat-demo:tts-voice',
  thinking: 'chat-demo:thinking',
  reasoningMode: 'chat-demo:reasoning-mode',
  search: 'chat-demo:search',
  siderCollapsed: 'chat-demo:sider-collapsed',
} as const

const embedded = isEmbedded()

// Stage 1 可能把 Key 留在旧版网页存储中。嵌入模式由 MyCHU 原生设置持有 Key，
// 这里只清理旧键，不自动导入，也不覆盖原生安全存储中的全局 Key。
if (embedded) {
  try {
    localStorage.removeItem(KEYS.apiKey)
  } catch {
    // 存储不可用时没有可清理的旧键。
  }
}

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
  } catch {
    // 存储不可用时只在内存中生效
  }
}

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
  (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

const initialLocale = (): Locale => {
  const saved = read(KEYS.locale)
  if (saved === 'zh-CN' || saved === 'en-US') {
    return saved
  }
  return isChineseBrowser() ? 'zh-CN' : 'en-US'
}

const initialLocation = (): UserLocation | null => {
  try {
    const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
    if (!location) {
      return null
    }
    return isChineseBrowser()
      ? location.region === 'CN' && location.province
        ? location
        : null
      : { region: location.region }
  } catch {
    return null
  }
}

/** 未保存过时跟随系统 */
const initialThemePreference = (): ThemePreference => {
  const hostTheme = hostConfig().theme
  if (hostTheme === 'light' || hostTheme === 'dark') {
    return hostTheme
  }
  const saved = read(KEYS.themePreference)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/** 未保存过时使用服务端默认音色 stella（海星） */
const initialTtsVoice = (): TtsVoice => (read(KEYS.ttsVoice) === 'tide' ? 'tide' : 'stella')

export const resolveInitialReasoningMode = (
  savedMode: string | null,
  savedThinking: string | null
): ReasoningMode => {
  if (savedMode === 'off' || savedMode === 'low' || savedMode === 'high' || savedMode === 'max') {
    return savedMode
  }
  if (savedThinking === 'false') {
    return 'off'
  }
  return DEFAULT_REASONING_EFFORT
}

export const resolveInitialSearch = (savedSearch: string | null): boolean => savedSearch !== 'false'

export const useSettings = create<Settings>(() => ({
  apiKey: embedded ? hostApiKey() : read(KEYS.apiKey),
  locale: initialLocale(),
  location: initialLocation(),
  themePreference: initialThemePreference(),
  ttsVoice: initialTtsVoice(),
  reasoningMode: resolveInitialReasoningMode(read(KEYS.reasoningMode), read(KEYS.thinking)),
  search: resolveInitialSearch(read(KEYS.search)),
  conversationTitles: embedded && hostConfig().conversationTitles !== false,
  siderCollapsed: read(KEYS.siderCollapsed) === 'true',
}))

export const setLocale = (locale: Locale) => {
  write(KEYS.locale, locale)
  useSettings.setState({ locale })
}

export const setLocation = (value: UserLocation | null) => {
  const location = normalizeLocation(value)
  write(KEYS.location, location ? JSON.stringify(location) : null)
  useSettings.setState({ location })
}

export const setThemePreference = (themePreference: ThemePreference) => {
  write(KEYS.themePreference, themePreference)
  useSettings.setState({ themePreference })
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
  write(KEYS.ttsVoice, ttsVoice)
  useSettings.setState({ ttsVoice })
}

export const setApiKey = (apiKey: string | null) => {
  // 嵌入模式不持久化 Key；设置界面由 MyCHU 原生页负责。
  if (!embedded) {
    write(KEYS.apiKey, apiKey)
  }
  useSettings.setState({ apiKey })
}

export const setReasoningMode = (reasoningMode: ReasoningMode) => {
  write(KEYS.reasoningMode, reasoningMode)
  write(KEYS.thinking, String(reasoningMode !== 'off'))
  useSettings.setState({ reasoningMode })
}

export const setSearch = (search: boolean) => {
  write(KEYS.search, String(search))
  useSettings.setState({ search })
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
  write(KEYS.siderCollapsed, String(siderCollapsed))
  useSettings.setState({ siderCollapsed })
}
