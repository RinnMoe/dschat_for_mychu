import assert from 'node:assert/strict'
import { test } from 'node:test'
import { library } from '@openuidev/intelligent-ui-library'
import { createParser, createStreamingParser } from '@openuidev/react-lang'
import {
  normalizeOpenUiDocument,
  proseFromOpenUiReply,
  splitOpenUiReply,
} from '../src/services/openui/replyParts.ts'
import { formatOpenUiFollowup, openUiFieldLabels } from '../src/services/openui/followup.ts'
import {
  hasOpenUiPreview,
  openUiIssue,
  replyInstructions,
  replyLibrary,
} from '../src/services/openui/library.ts'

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

test('renders a raw OpenUI document while leaving a fenced code example as Markdown', () => {
  const result = splitOpenUiReply(program)
  assert.equal(result[0].type, 'openui')
  assert.equal(result[0].program, program)
  assert.equal(proseFromOpenUiReply(result), '')
  assert.equal(splitOpenUiReply(fence + 'js\n' + program + '\n' + fence)[0].type, 'markdown')
  assert.equal(splitOpenUiReply(program + 'x'.repeat(65536))[0].tooLarge, true)
})

test('recovers a bare OpenUI document after a Markdown introduction', () => {
  const intro = '高斯定理描述电通量和包围的净电荷之间的关系。\r\n\r\n'
  const parts = splitOpenUiReply(intro + program)
  assert.deepEqual(parts, [
    { type: 'markdown', offset: 0, text: intro },
    {
      type: 'openui',
      offset: intro.length,
      program,
      closed: true,
      tooLarge: false,
      recovered: true,
    },
  ])
  assert.equal(proseFromOpenUiReply(parts), intro.trim())
  const parser = createStreamingParser(replyLibrary.toJSONSchema(), replyLibrary.root)
  assert.equal(hasOpenUiPreview(parser.set(parts[1].program.split('\n')[0], false)), true)
  assert.equal(openUiIssue(parser.set(parts[1].program, true)), null)
})

test('leaves OpenUI examples inside ordinary Markdown containers alone', () => {
  const intro = '语法示例：\n\n'
  for (const example of [
    fence + 'text\n' + program + '\n' + fence,
    '> ' + program.replaceAll('\n', '\n> '),
    '- ' + program.replaceAll('\n', '\n  '),
    '`示例\n' + program + '`',
  ]) {
    assert.deepEqual(splitOpenUiReply(intro + example), [
      { type: 'markdown', offset: 0, text: intro + example },
    ])
  }
})

test('uses the same OpenUI document format for text and interactive replies', () => {
  const document = replyInstructions()
  assert.ok(document.startsWith('Each new reply must be a single valid OpenUI Lang program'))
  assert.ok(
    document.includes('For an ordinary text answer or a request for text only, use Markdown')
  )
  assert.ok(document.includes('Answer with a working tool whenever the request involves numbers'))
  assert.ok(document.includes('Draw with Svg whenever the user would otherwise have to picture it'))
  assert.ok(document.includes('Example 3: Step-by-step'))
  assert.ok(!document.includes('## Inline Mode'))
  assert.ok(!document.includes('HtmlView'))
  assert.ok(replyInstructions(true).includes('## Inline Mode'))
  const parser = createParser(replyLibrary.toJSONSchema(), replyLibrary.root)
  for (const [answer, component] of [
    ['root = Col([Markdown("谷歌的英文是 **Google**。")])', 'Markdown'],
    [program, 'Slider'],
  ]) {
    const result = parser.parse(splitOpenUiReply(answer)[0].program)
    assert.equal(openUiIssue(result), null)
    assert.equal(result.root.typeName, 'Col')
    assert.ok(result.root.props.children.some((child) => child.typeName === component))
  }
})

test('unwraps only a whole tagged OpenUI program without changing its statements', () => {
  const wrapped = fence + 'openui\n' + program + '\n' + fence
  assert.equal(normalizeOpenUiDocument(wrapped), program)
  assert.equal(normalizeOpenUiDocument(wrapped + '\n\nMore text'), undefined)
  assert.equal(normalizeOpenUiDocument(fence + 'js\n' + program + '\n' + fence), undefined)
})

test('keeps renderable nodes while an official streaming parser waits for a forward reference', () => {
  const parser = createStreamingParser(replyLibrary.toJSONSchema(), replyLibrary.root)
  const first = 'root = Col([Text("说明"), later])\n'
  assert.equal(hasOpenUiPreview(parser.set(first, false)), true)
  assert.equal(openUiIssue(parser.set(first, true)), 'reference')
  assert.equal(openUiIssue(parser.set(first + 'later = Text("完成")', true)), null)
})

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
  assert.equal(proseFromOpenUiReply(parts), '说明 [citation:1]\n\n继续。\n\n结论。')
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
