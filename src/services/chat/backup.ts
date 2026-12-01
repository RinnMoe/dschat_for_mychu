import { formatDate } from '../../utils/format.js'
import * as db from './db.js'
import { settleReply } from './reply.js'
import { initChat, useChatStore } from './store.js'
import type { Session } from './types.js'

const MAX_EXPORT_BYTES = 32 * 1024 * 1024

export type ExportHistoryResult =
  | { empty: true }
  | { empty: false; name: string; base64: string }

export class ArchiveTooLargeError extends Error {
  constructor() {
    super('file_too_large')
    this.name = 'ArchiveTooLargeError'
  }
}

const pad2 = (value: number) => String(value).padStart(2, '0')

const backupFileName = (date: Date) => {
  const day = (formatDate(date) ?? '').replaceAll('-', '')
  const time = `${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`
  return `deepseek_data-${day}-${time}.zip`
}

const toBase64 = (bytes: Uint8Array): string => {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

const settleSessionForExport = (session: Session): Session => ({
  ...session,
  messages: session.messages.map((message) =>
    message.role === 'assistant' &&
    (message.status === 'pending' || message.status === 'streaming')
      ? settleReply(message, 'stopped', session.updatedAt)
      : message
  ),
})

let exportQueue: Promise<unknown> = Promise.resolve()

const enqueueExport = <T>(run: () => Promise<T>): Promise<T> => {
  const task = exportQueue.then(run)
  exportQueue = task.catch(() => {})
  return task
}

export const buildExportPayload = async (
  readSessions: () => AsyncGenerator<Session>
): Promise<ExportHistoryResult> => {
  const collected: Session[] = []
  for await (const session of readSessions()) {
    collected.push(settleSessionForExport(session))
  }
  if (collected.length === 0) {
    return { empty: true }
  }
  const { exportArchive } = await import('./history/exportArchive.js')
  const blob = await exportArchive(collected)
  if (blob.size > MAX_EXPORT_BYTES) {
    throw new ArchiveTooLargeError()
  }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return {
    empty: false,
    name: backupFileName(new Date()),
    base64: toBase64(bytes),
  }
}

/** 从活跃会话存储 + IndexedDB 导出全部历史对话为 ZIP。 */
export const exportHistory = (): Promise<ExportHistoryResult> =>
  enqueueExport(async () => {
    await initChat()
    const { sessions, sessionCache } = useChatStore.getState()
    return buildExportPayload(async function* () {
      for (const summary of sessions) {
        const stored = Object.hasOwn(sessionCache, summary.id)
          ? sessionCache[summary.id]
          : await db.loadSession(summary.id)
        if (stored) {
          yield { ...stored, ...summary }
        }
      }
    })
  })

/** 独立无头导出页：直接从 IndexedDB 导出全部历史对话为 ZIP。 */
export const exportHistoryFromDb = (): Promise<ExportHistoryResult> =>
  enqueueExport(async () => {
    const summaries = await db.loadSessionSummaries()
    return buildExportPayload(async function* () {
      for (const summary of summaries) {
        const stored = await db.loadSession(summary.id)
        if (stored) {
          yield { ...stored, ...summary }
        }
      }
    })
  })
