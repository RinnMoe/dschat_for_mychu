import { exportHistory as createExport, importHistory as applyImport } from '../services/chat/backup.js'
import { initChat } from '../services/chat/store.js'

const toBase64 = (bytes: Uint8Array): string => {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

const fromBase64 = (value: string): Uint8Array => {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

export type BackupBridge = {
  exportHistory: () => Promise<{ name: string; base64: string }>
  importHistory: (name: string, base64: string) => Promise<number>
}

const bridge: BackupBridge = {
  exportHistory: async () => {
    await initChat()
    const { name, blob } = await createExport()
    const bytes = new Uint8Array(await blob.arrayBuffer())
    return { name, base64: toBase64(bytes) }
  },
  importHistory: async (name, base64) => {
    await initChat()
    const bytes = fromBase64(base64)
    const buffer = new ArrayBuffer(bytes.length)
    new Uint8Array(buffer).set(bytes)
    const file = new File([buffer], name, { type: 'application/zip' })
    return applyImport(file)
  },
}

declare global {
  interface Window {
    __MYCHU_BACKUP__?: BackupBridge
  }
}

window.__MYCHU_BACKUP__ = bridge
