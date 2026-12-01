import { exportHistoryFromDb, type ExportHistoryResult } from '../services/chat/backup.js'

export type HeadlessExportResult =
  | ExportHistoryResult
  | { empty?: false; error: string }

declare global {
  interface Window {
    exportMyChuChatDemo?: () => Promise<HeadlessExportResult>
  }
}

window.exportMyChuChatDemo = async (): Promise<HeadlessExportResult> => {
  try {
    return await exportHistoryFromDb()
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}
