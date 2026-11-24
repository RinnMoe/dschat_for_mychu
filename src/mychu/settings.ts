import { clearHistory } from '../services/chat/store.js'
import { isEmbedded } from './host.js'

declare global {
  interface Window {
    __MYCHU_SETTINGS__?: {
      clearHistory: () => Promise<boolean>
    }
  }
}

export const setupHostSettings = () => {
  if (!isEmbedded()) {
    return
  }
  window.__MYCHU_SETTINGS__ = {
    clearHistory: async () => {
      await clearHistory()
      return true
    },
  }
}
