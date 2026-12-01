import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'

register('./ts-resolve-loader.mjs', import.meta.url)

globalThis.__API_ORIGIN__ ??= 'https://api.deepseek.com'

const { writeArchive } = await import('../src/services/chat/history/zipWriter.ts')
const { exportArchive } = await import('../src/services/chat/history/exportArchive.ts')

const parseZipEntries = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocdOffset = bytes.byteLength - 22
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50)
  const count = view.getUint16(eocdOffset + 10, true)
  const decoder = new TextDecoder()
  const entries = new Map()
  let cursor = 0
  for (let i = 0; i < count; i += 1) {
    assert.equal(view.getUint32(cursor, true), 0x04034b50)
    const flags = view.getUint16(cursor + 6, true)
    assert.equal((flags & 0x0800) !== 0, true)
    const size = view.getUint32(cursor + 18, true)
    const nameLen = view.getUint16(cursor + 26, true)
    const extraLen = view.getUint16(cursor + 28, true)
    const nameStart = cursor + 30
    const dataStart = nameStart + nameLen + extraLen
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen))
    entries.set(name, bytes.subarray(dataStart, dataStart + size))
    cursor = dataStart + size
  }
  return entries
}

test('writeArchive writes valid UTF-8 PKZIP STORE entries', async () => {
  const blob = await writeArchive([
    { name: 'manifest.json', blob: new Blob(['{"version":1}']) },
    { name: 'chat_sessions/中文_图片.png', blob: new Blob([new Uint8Array([1, 2, 3, 4])]) },
  ])
  const entries = parseZipEntries(new Uint8Array(await blob.arrayBuffer()))
  assert.equal(entries.size, 2)
  assert.equal(new TextDecoder().decode(entries.get('manifest.json')), '{"version":1}')
  assert.deepEqual([...entries.get('chat_sessions/中文_图片.png')], [1, 2, 3, 4])
})

test('exportArchive writes sessions, multi-step tool fragments, and image attachments without credentials', async () => {
  const imageBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
  const session = {
    id: 's-1',
    title: '多步测试',
    createdAt: 1700000000000,
    updatedAt: 1700000005000,
    messages: [
      {
        id: 'u-1',
        role: 'user',
        content: '算一下图片里的账单',
        createdAt: 1700000000000,
        files: [
          {
            id: 'img-1',
            serverId: 'file-server-1',
            name: 'bill.png',
            size: imageBytes.length,
            isImage: true,
            mimeType: 'image/png',
          },
        ],
      },
      {
        id: 'a-1',
        role: 'assistant',
        parentId: 'u-1',
        createdAt: 1700000001000,
        model: 'deepseek-flash',
        thinking: true,
        prefix: false,
        status: 'done',
        totalUsage: {
          input_tokens: 100,
          cache_creation_input_tokens: 0,
          cache_read_input_tokens: 20,
          output_tokens: 30,
        },
        blocks: [
          { type: 'thinking', thinking: '计算前先规划', elapsedSeconds: 2 },
          { type: 'tool_use', id: 't1', name: 'calculate', input: { expression: '12+8' } },
          { type: 'tool_result', tool_use_id: 't1', content: '{"result":20}', status: 'ok' },
          { type: 'text', text: '合计 20 元。' },
        ],
      },
    ],
  }

  const blob = await exportArchive([session], async (id) =>
    id === 'img-1' ? new Blob([imageBytes], { type: 'image/png' }) : undefined
  )
  const entries = parseZipEntries(new Uint8Array(await blob.arrayBuffer()))

  const manifest = JSON.parse(new TextDecoder().decode(entries.get('manifest.json')))
  assert.equal(manifest.export_format_version, 1)

  const sessionFile = JSON.parse(new TextDecoder().decode(entries.get('chat_sessions/s-1.json')))
  assert.equal(sessionFile.title, '多步测试')
  assert.equal(sessionFile.messages.length, 2)
  const assistantFragments = sessionFile.messages[1].fragments
  assert.deepEqual(
    assistantFragments.map((f) => f.type),
    ['THINK', 'TOOL_CALL', 'TOOL_RESULT', 'RESPONSE']
  )
  assert.equal(entries.has('user.json'), false)
  assert.deepEqual([...entries.get('chat_sessions/s-1_files/img-1_bill.png')], [...imageBytes])
})
