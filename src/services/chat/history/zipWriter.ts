const ZIP64_SIZE = 0xffffffff
const ZIP64_COUNT = 0xffff

export class ArchiveLimitError extends Error {
  constructor() {
    super('History archive requires unsupported ZIP64 fields')
    this.name = 'ArchiveLimitError'
  }
}

const invalid = (): never => {
  throw new Error('Invalid history archive entry')
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const entryName = (name: string): { name: string; bytes: Uint8Array } => {
  const normalized = name.normalize('NFC')
  if (
    !normalized ||
    normalized.includes('\\') ||
    normalized.includes('\0') ||
    /^[A-Za-z]:/.test(normalized) ||
    normalized.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    invalid()
  }
  const bytes = encoder.encode(normalized)
  if (bytes.length > 0xffff) {
    throw new ArchiveLimitError()
  }
  if (decoder.decode(bytes) !== normalized) {
    invalid()
  }
  return { name: normalized, bytes }
}

const DOS_TIME = 0
const DOS_DATE = 0x0021 // 1980-01-01
const UTF8_FLAG = 0x0800

/** 零依赖 PKZIP STORE 打包器（UTF-8 文件名 + 标准 IEEE CRC-32）。 */
export const writeArchive = async (entries: { name: string; blob: Blob }[]): Promise<Blob> => {
  if (entries.length >= ZIP64_COUNT) {
    throw new ArchiveLimitError()
  }

  const seen = new Set<string>()
  const parts: ArrayBuffer[] = []
  const centralRecords: ArrayBuffer[] = []
  let offset = 0
  let centralSize = 0

  for (const { name, blob } of entries) {
    const normalized = entryName(name)
    if (seen.has(normalized.name)) {
      invalid()
    }
    seen.add(normalized.name)

    const buffer = await blob.arrayBuffer()
    const data = new Uint8Array(buffer)
    if (data.byteLength >= ZIP64_SIZE) {
      throw new ArchiveLimitError()
    }
    const crc = crc32(data)
    const nameLen = normalized.bytes.byteLength

    const localBuffer = new ArrayBuffer(30 + nameLen)
    const local = new Uint8Array(localBuffer)
    const lv = new DataView(localBuffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, UTF8_FLAG, true)
    lv.setUint16(8, 0, true)
    lv.setUint16(10, DOS_TIME, true)
    lv.setUint16(12, DOS_DATE, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, data.byteLength, true)
    lv.setUint32(22, data.byteLength, true)
    lv.setUint16(26, nameLen, true)
    lv.setUint16(28, 0, true)
    local.set(normalized.bytes, 30)

    parts.push(localBuffer, buffer)

    const centralBuffer = new ArrayBuffer(46 + nameLen)
    const central = new Uint8Array(centralBuffer)
    const cv = new DataView(centralBuffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, UTF8_FLAG, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, DOS_TIME, true)
    cv.setUint16(14, DOS_DATE, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, data.byteLength, true)
    cv.setUint32(24, data.byteLength, true)
    cv.setUint16(28, nameLen, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, offset, true)
    central.set(normalized.bytes, 46)
    centralRecords.push(centralBuffer)

    offset += local.byteLength + data.byteLength
    centralSize += central.byteLength
    if (offset >= ZIP64_SIZE || centralSize >= ZIP64_SIZE || offset + centralSize + 22 >= ZIP64_SIZE) {
      throw new ArchiveLimitError()
    }
  }

  for (const record of centralRecords) {
    parts.push(record)
  }

  const eocdBuffer = new ArrayBuffer(22)
  const ev = new DataView(eocdBuffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)
  ev.setUint16(20, 0, true)
  parts.push(eocdBuffer)

  return new Blob(parts, { type: 'application/zip' })
}
