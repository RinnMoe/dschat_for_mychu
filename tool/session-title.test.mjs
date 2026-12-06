import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'

register('./ts-resolve-loader.mjs', import.meta.url)
globalThis.__API_ORIGIN__ = 'https://api.deepseek.com'
const { generateSessionTitle } = await import('../src/services/chat/sessionTitle.ts')

const captureInput = async (t, messages, previousTitle) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'Updated topic' }],
    })
  )
  const title = await generateSessionTitle('test-key', messages, previousTitle, new AbortController().signal)
  assert.equal(title, 'Updated topic')
  assert.equal(fetch.mock.callCount(), 1)
  const [, request] = fetch.mock.calls[0].arguments
  const input = JSON.parse(request.body).messages[0].content
  assert.ok(Buffer.byteLength(input, 'utf8') <= 4096)
  return JSON.parse(input)
}

test('sends short conversations in full with their existing title', async (t) => {
  const messages = ['Where is the library?', 'When does it open?']
  assert.deepEqual(await captureInput(t, messages, 'Campus library'), {
    messages,
    currentTitle: 'Campus library',
  })
})

test('keeps recent messages in order after accumulated history exceeds the title budget', async (t) => {
  const recent = ['I want to switch topics.', '校园公交怎么走？']
  assert.deepEqual(await captureInput(t, ['文'.repeat(1500), ...recent], 'Campus library'), {
    messages: recent,
    currentTitle: 'Campus library',
  })
})

test('clips an oversized newest message at a Unicode boundary and budgets JSON escapes', async (t) => {
  const newest = '新主题\n' + ('🌏"\\\t' + String.fromCharCode(1)).repeat(800)
  const result = await captureInput(t, ['Old subject', newest], 'Previous "title"')
  assert.equal(result.currentTitle, 'Previous "title"')
  assert.equal(result.messages.length, 1)
  assert.ok(result.messages[0].endsWith('…'))
  const excerpt = result.messages[0].slice(0, -1)
  assert.ok(newest.startsWith(excerpt))
  assert.ok(excerpt.isWellFormed())
})
