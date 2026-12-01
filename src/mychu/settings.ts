import { readUserIdentity, type UserIdentityProfile } from '../services/agent/userIdentity.js'
import { exportHistory, type ExportHistoryResult } from '../services/chat/backup.js'
import { clearHistory } from '../services/chat/store.js'
import { isEmbedded } from './host.js'

declare global {
  interface Window {
    __MYCHU_SETTINGS__?: {
      clearHistory: () => Promise<boolean>
      exportHistory: () => Promise<ExportHistoryResult>
      getUserIdentity: () => UserIdentityProfile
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
    exportHistory: () => exportHistory(),
    getUserIdentity: () => readUserIdentity().profile,
  }
}
