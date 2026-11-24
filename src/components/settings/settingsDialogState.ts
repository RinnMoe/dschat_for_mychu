import { create } from 'zustand'
import { useSettings } from '../../services/settings.js'
import { hasHostBridge, openHostSettings } from '../../mychu/bridge.js'
import { isEmbedded } from '../../mychu/host.js'

/** 设置弹窗的分组：通用设置 / 数据管理 */
export type SettingsSection = 'general' | 'data'

/** 设置弹窗：侧边栏底部、没有 API Key 时的操作与 401 提示都可以打开；section 为打开时选中的分组 */
export const useSettingsDialog = create(() => ({
  open: false,
  section: 'general' as SettingsSection,
}))

export const openSettings = (section: SettingsSection) => {
  if (isEmbedded()) {
    if (hasHostBridge()) {
      void openHostSettings().catch(() => {})
    }
  } else {
    useSettingsDialog.setState({ open: true, section })
  }
}

export const closeSettings = () => useSettingsDialog.setState({ open: false })

/** 嵌入 MyCHU 时 API 设置由宿主统一管理，不再打开 chat-demo 设置弹窗。 */
export const openApiSettings = () => openSettings('data')

/** 没有 API Key 时打开宿主或网页的 API 设置，返回是否已有 Key */
export const ensureApiKey = () => {
  if (useSettings.getState().apiKey) {
    return true
  }
  openApiSettings()
  return false
}
