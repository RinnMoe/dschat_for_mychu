import assert from 'node:assert/strict'
import { test } from 'node:test'
import { proseFromOpenUiReply, splitOpenUiReply } from '../src/services/openui/replyParts.ts'

const fence = '```'
const start = fence + 'openui-lang\n'
const program = 'root = Col([Text("合计"), Slider($count, 1, 10)])\n$count = 2'

test('preserves Markdown and citations on both sides of several OpenUI Lang blocks', () => {
  const text =
    '说明 [citation:1]\n\n' +
    start +
    program +
    '\n' +
    fence +
    '\n\n继续。\n\n' +
    start +
    program +
    '\n' +
    fence +
    '\n\n结论。'
  const parts = splitOpenUiReply(text)
  assert.deepEqual(
    parts.map(({ type }) => type),
    ['markdown', 'openui', 'markdown', 'openui', 'markdown']
  )
  assert.equal(parts[1].program, program)
  assert.equal(parts[1].closed, true)
  assert.equal(proseFromOpenUiReply(text), '说明 [citation:1]\n\n继续。\n\n结论。')
})

test('distinguishes partial streams, ordinary code, and nested examples', () => {
  assert.equal(splitOpenUiReply(start + program)[0].closed, false)
  assert.equal(splitOpenUiReply(start + program + '\n    ' + fence)[0].closed, false)
  assert.equal(splitOpenUiReply(fence + '+\n' + start + program)[0].type, 'markdown')
  assert.equal(splitOpenUiReply('> ' + start + '> ' + program + '\n> ' + fence)[0].type, 'markdown')
})

test('does not hand oversized programs or surplus regions to the runtime', () => {
  assert.equal(splitOpenUiReply(start + 'x'.repeat(32769) + '\n' + fence)[0].program, '')
  const text = Array.from({ length: 4 }, () => start + program + '\n' + fence).join('\n\n')
  assert.equal(
    splitOpenUiReply(text).filter((part) => part.type === 'openui' && !part.tooLarge).length,
    3
  )
})
