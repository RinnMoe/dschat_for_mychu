import assert from 'node:assert/strict'
import { test } from 'node:test'
import { library } from '@openuidev/intelligent-ui-library'
import { createParser } from '@openuidev/react-lang'
import { proseFromOpenUiReply, splitOpenUiReply } from '../src/services/openui/replyParts.ts'
import { formatOpenUiFollowup, openUiFieldLabels } from '../src/services/openui/followup.ts'

test('formats OpenUI follow-up data using control labels and readable values', () => {
  const parser = createParser(library.toJSONSchema(), library.root)
  const { root } = parser.parse(
    [
      'root = Col([Slider($qty, 1, 12, 1, "人数"), reminder])',
      '$qty = 4',
      '$note = false',
      'reminder = Checkbox($note, "提醒")',
    ].join('\n')
  )
  const fields = openUiFieldLabels(root)
  const labels = { yes: '是', no: '否', separator: '：', join: '、' }
  assert.equal(
    formatOpenUiFollowup(
      '按当前费用继续安排',
      {
        $qty: 4,
        reminder: { value: false, componentType: 'Checkbox' },
        blank: '',
      },
      fields,
      labels
    ),
    '按当前费用继续安排\n人数：4、提醒：否'
  )
  assert.equal(formatOpenUiFollowup('继续安排', {}, fields, labels), '继续安排')
})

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
