import { callHost, hasHostBridge } from './bridge.js'

const MAX_SAVE_BYTES = 32 * 1024 * 1024

const toBase64 = (bytes: Uint8Array): string => {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

/**
 * 优先把 Blob 交给 MyCHU 原生保存；浏览器开发模式回退到下载链接。
 * 返回值表示宿主是否已经接管保存。
 */
export const saveBlob = async (blob: Blob, name: string): Promise<boolean> => {
  if (!hasHostBridge()) { return false }
  if (blob.size > MAX_SAVE_BYTES) {
    throw new Error('file_too_large')
  }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  await callHost('files.save', {
    name,
    mime: blob.type || 'application/zip',
    base64: toBase64(bytes),
  })
  return true
}
