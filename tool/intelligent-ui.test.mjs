import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

// The app's TypeScript uses .js import specifiers for bundled output.
const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      context.parentURL?.includes('/src/') &&
      specifier.startsWith('.') &&
      specifier.endsWith('.js')
    ) {
      return nextResolve(specifier.slice(0, -3) + '.ts', context)
    }
    return nextResolve(specifier, context)
  },
})
const { splitReplyText } = await import('../src/services/intelligentUi/replyParts.ts')
const { processPartialHtml, clampReportedHeight } =
  await import('../src/services/intelligentUi/openPreview.ts')
const { bubbleSortFrames } = await import('../src/services/intelligentUi/timeline.ts')
const { surfaceSchema } = await import('../src/services/intelligentUi/surfaceSchema.ts')
const { tableCsv } = await import('../src/services/intelligentUi/csv.ts')
const { availablePresentationTools, resolvePresentationTools } =
  await import('../src/services/intelligentUi/presentationTools.ts')
const { applyEvent, canContinueReply, settleReply, toRequestMessages, toToolContinuationMessages } =
  await import('../src/services/chat/reply.ts')
const { buildReplyView } = await import('../src/services/chat/view.ts')
hook.deregister()

const fence = String.fromCharCode(96).repeat(3)
const opening = fence + 'mychu-ui-v1\n'
const closing = fence + '\n'
const record = (value) => JSON.stringify(value) + '\n'
const start = (renderer) => record({ type: 'start', renderer, title: '组件', summary: '文字摘要' })
const table = record({ type: 'table', columns: ['项目'], rows: [['甲']] })
const bar = record({ type: 'bar', data: [{ label: '甲', value: 42 }], unit: '元' })
const html = record({ type: 'html', value: '<p>比较中点</p>' })
const script = record({ type: 'jsFunctions', value: 'function update() {}' })
const activity = (text, streaming = false) =>
  splitReplyText(text, streaming).find((part) => part.type === 'activity')?.activity

test('keeps an interactive fence as Markdown when the reply was created with the setting off', () => {
  const text = opening + start('native') + table + closing
  const reply = {
    id: 'a',
    role: 'assistant',
    status: 'done',
    createdAt: 2,
    interactiveRepliesEnabled: false,
    blocks: [{ type: 'text', text }],
  }
  const { parts } = buildReplyView(reply, false).answer
  assert.equal(parts.length, 1)
  assert.equal(parts[0].type, 'markdown')
  assert.equal(parts[0].markdown, text)
  assert.equal(
    buildReplyView({ ...reply, interactiveRepliesEnabled: undefined }, false).answer.parts[0].type,
    'activity'
  )
})

test('interleaves prose, a completed widget and follow-up prose', () => {
  const text = '开场。\n\n' + opening + start('native') + table + closing + '\n下一段。'
  const spans = splitReplyText(text, true)
  assert.deepEqual(
    spans.map((item) => item.type),
    ['markdown', 'activity', 'markdown']
  )
  assert.equal(spans[1].activity.kind, 'native')
  assert.equal(text.slice(spans[2].start, spans[2].end).trim(), '下一段。')
})

test('holds a split fence and a split JSON record until complete', () => {
  assert.equal(activity(fence + 'mychu-ui-v', true).kind, 'pending')
  assert.equal(activity(opening + start('native') + table.slice(0, -2), true).kind, 'pending')
  assert.equal(activity(opening + start('native') + table, true).kind, 'native')
})

test('keeps ordinary code fences and nested examples as Markdown', () => {
  const ordinary = fence + 'js\nconsole.log("hello");\n' + closing
  const quoted =
    fence +
    fence[0] +
    'markdown\n' +
    opening +
    start('native') +
    table +
    closing +
    fence +
    fence[0] +
    '\n'
  assert.deepEqual(splitReplyText(ordinary, false), [
    { type: 'markdown', start: 0, end: ordinary.length },
  ])
  assert.equal(activity(quoted), undefined)
})

test('shows an inert preview, restores a completed widget and falls back on interruption', () => {
  const prefix = opening + start('sandbox') + html
  const preview = activity(prefix, true)
  assert.equal(preview.kind, 'sandbox')
  assert.equal(preview.content.htmlComplete, false)
  assert.equal(activity(prefix).kind, 'fallback')
  const completed = activity(prefix + script + closing)
  assert.equal(completed.content.htmlComplete, true)
  assert.deepEqual(completed.content.html, ['<p>比较中点</p>'])
})

test('uses the readable summary for malformed records and unsupported versions', () => {
  const malformed = activity(opening + start('sandbox') + script + html + closing)
  const unknown = activity(opening.replace('v1', 'v2') + start('native') + table + closing)
  assert.equal(malformed.kind, 'fallback')
  assert.equal(malformed.summary, '文字摘要')
  assert.equal(unknown.kind, 'fallback')
  assert.equal(unknown.summary, '文字摘要')
})

test('accepts several related native records and keeps the shared summary', () => {
  const sortable = record({ type: 'table', sortable: true, columns: ['项目'], rows: [['甲']] })
  const titled = record({
    type: 'bar',
    title: '费用',
    data: [{ label: '甲', value: 42 }],
    unit: '元',
  })
  const result = activity(opening + start('native') + sortable + titled + closing)
  assert.equal(result.kind, 'native')
  assert.deepEqual(
    result.widgets.map(({ type }) => type),
    ['table', 'bar']
  )
  assert.equal(result.widgets[0].sortable, true)
  assert.equal(result.widgets[1].title, '费用')
  assert.equal(result.summary, '文字摘要')
  assert.equal(activity(opening + start('native') + table + html + closing).kind, 'fallback')
})

test('recovers native records without a header inside a closed versioned fence', () => {
  const result = activity(opening + bar + closing)
  assert.equal(result.kind, 'native')
  assert.equal(result.widgets[0].type, 'bar')
  assert.equal(activity(opening + bar).kind, 'fallback')
  assert.equal(activity(opening + html + closing).kind, 'fallback')
  assert.equal(activity(opening.replace('v1', 'v2') + bar + closing).kind, 'fallback')
  assert.equal(activity(bar), undefined)
  const next = record({ type: 'followup', options: [{ label: '继续', prompt: '继续说明' }] })
  assert.equal(activity(opening + next + closing).widgets[0].type, 'followup')
})

test('recovers bare protocol records and retains the surrounding Markdown offsets', () => {
  const bare = start('native') + table + bar
  const text = ('说明\n\n' + bare + '\n正文 [citation:1]').replaceAll('\n', '\r\n')
  const spans = splitReplyText(text, false)
  assert.deepEqual(
    spans.map(({ type }) => type),
    ['markdown', 'activity', 'markdown']
  )
  assert.deepEqual(
    spans[1].activity.widgets.map(({ type }) => type),
    ['table', 'bar']
  )
  assert.equal(text.slice(spans[2].start, spans[2].end).trim(), '正文 [citation:1]')
  assert.equal(spans.map(({ start, end }) => text.slice(start, end)).join(''), text)
  assert.equal(activity(fence + 'json\n' + bare + closing), undefined)
  assert.equal(activity('{"type":"start","status":"ready"}\n' + table), undefined)
})

test('previews bare sandbox markup and enables it only after successful completion', () => {
  const prefix = start('sandbox') + html
  const suffix = record({
    type: 'followup',
    options: [{ label: '继续', prompt: '继续说明' }],
  })
  const preview = activity(prefix, true)
  assert.equal(preview.kind, 'sandbox')
  assert.equal(preview.content.htmlComplete, false)
  assert.equal(splitReplyText(prefix + script, false, false)[0].activity.kind, 'fallback')
  assert.equal(activity(prefix + '{"type":"html","value":').kind, 'fallback')
  const complete = activity(prefix + script + suffix)
  assert.equal(complete.kind, 'sandbox')
  assert.equal(complete.content.htmlComplete, true)
  assert.equal(activity(opening + prefix + script + suffix + closing).kind, 'fallback')
})

test('trims incomplete preview fragments and clamps the reported height', () => {
  assert.equal(processPartialHtml('<style>td{}</style><p>内容</p><div'), '<p>内容</p>')
  assert.equal(processPartialHtml('<p>甲 &amp'), '<p>甲 ')
  assert.equal(clampReportedHeight(42.2), 43)
  assert.equal(clampReportedHeight(5000), 960)
  assert.equal(clampReportedHeight(Infinity), null)
})

test('validates additional native widgets with a separate fence completion flag', () => {
  const selectors = record({ type: 'followup', options: [{ label: '展示', prompt: '接着演示。' }] })
  const openSelector = activity(opening + start('native') + selectors, true)
  const closedSelector = activity(opening + start('native') + selectors + closing)
  assert.equal(openSelector.complete, false)
  assert.equal(closedSelector.complete, true)
  assert.equal(closedSelector.widgets[0].options[0].prompt, '接着演示。')
  assert.equal(activity(opening + start('native') + selectors).kind, 'fallback')

  const chart = {
    type: 'dashboard',
    metrics: [{ id: 'users', label: '用户' }],
    periods: [
      { label: '一周', points: ['周一', '周二'], series: [{ metric: 'users', values: [1, 2] }] },
    ],
    source: '模拟数据',
  }
  assert.equal(
    activity(opening + start('native') + record(chart) + closing).widgets[0].type,
    'dashboard'
  )
  chart.periods[0].series[0].values.pop()
  assert.equal(activity(opening + start('native') + record(chart) + closing).kind, 'fallback')
})

test('records immutable compare and swap frames and rejects invalid lesson highlights', () => {
  const input = [4, 2, 2, -1]
  const frames = bubbleSortFrames(input, ({ type }) => type)
  assert.deepEqual(input, [4, 2, 2, -1])
  assert.deepEqual(frames[0].values, input)
  assert.deepEqual(frames.at(-1).values, [-1, 2, 2, 4])
  assert.deepEqual(frames.at(-1).settled, [0, 1, 2, 3])
  assert.ok(frames.some(({ text }) => text === 'compare'))
  assert.ok(frames.some(({ text }) => text === 'swap'))
  const badFrame = record({
    type: 'timeline',
    frames: [{ values: [3, 2], focus: [2], text: '越界' }],
  })
  assert.equal(activity(opening + start('native') + badFrame + closing).kind, 'fallback')
})

test('validates composition before mounting and preserves nested widget state', () => {
  const widget = {
    type: 'surface',
    root: 'main',
    nodes: [
      { id: 'main', kind: 'stack', children: ['limit', 'table'] },
      {
        id: 'limit',
        kind: 'field',
        control: 'range',
        label: '上限',
        bind: 'limit',
        min: 1,
        max: 10,
      },
      { id: 'table', kind: 'table', label: '明细', columns: ['数量'], rows: 'items', search: true },
    ],
    state: { limit: 1, items: [[4], [8]] },
  }
  assert.equal(
    activity(opening + start('native') + record(widget) + closing).widgets[0].type,
    'surface'
  )
  assert.equal(activity(opening + record(widget) + closing).kind, 'fallback')
  assert.deepEqual(surfaceSchema.parse(widget).state.items, [[4], [8]])
  assert.equal(
    surfaceSchema.safeParse({
      ...widget,
      nodes: [{ id: 'main', kind: 'stack', children: ['main'] }],
    }).success,
    false
  )
  assert.equal(
    surfaceSchema.safeParse({
      ...widget,
      state: JSON.parse('{"limit":1,"constructor":{"prototype":[]}}'),
    }).success,
    false
  )
})

const comparison = {
  title: '出行选择',
  summary: '地铁在预算内且留出的时间更充足。',
  columns: ['方式', '时间（分）', '费用（元）'],
  rows: [
    ['公交', 48, 3],
    ['地铁', 32, 7],
    ['出租车', 18, 26],
  ],
}
const calculator = {
  title: '人均餐费',
  summary: '六人起全桌打九折。',
  inputs: [{ id: 'people', label: '人数', initial: 4, min: 4, max: 8 }],
  calculations: [
    { id: 'eligible', op: 'at_least', left: 'people', right: 6 },
    { id: 'discount', op: 'multiply', left: 'eligible', right: 36 },
    { id: 'total', op: 'subtract', left: 360, right: 'discount' },
    { id: 'share', op: 'divide', left: 'total', right: 'people' },
  ],
  outputs: [{ ref: 'share', label: '每人', unit: '元' }],
}
const call = (name, input, id = 'call-1') => ({
  type: 'tool_use',
  id,
  name,
  input,
  inputComplete: true,
})
const runTool = (name, input) =>
  resolvePresentationTools([call(name, input)], availablePresentationTools([]), [])[0]

test('presents comparable values and keeps the table when the chart is invalid', () => {
  const result = runTool('present_comparison', {
    ...comparison,
    chart: { valueColumn: 1, unit: '分' },
  })
  assert.equal(result.status, 'ok')
  assert.deepEqual(result.presentation.widgets[1].data, [
    { label: '公交', value: 48 },
    { label: '地铁', value: 32 },
    { label: '出租车', value: 18 },
  ])
  const partial = runTool('present_comparison', { ...comparison, chart: { valueColumn: 0 } })
  assert.deepEqual(
    partial.presentation.widgets.map((widget) => widget.type),
    ['table']
  )
  assert.equal(runTool('present_comparison', { ...comparison, rows: [['甲']] }).status, 'error')
  const duplicate = resolvePresentationTools(
    [call('present_comparison', comparison, 'call-2')],
    availablePresentationTools([result]),
    [result]
  )[0]
  assert.equal(duplicate.presentation, undefined)
})

test('compiles a general calculator and rejects unresolved operands', () => {
  const result = runTool('present_calculator', calculator)
  const surface = surfaceSchema.parse(result.presentation.widgets[0])
  const run = (people) =>
    runInNewContext(surface.program + '; update(state)', {
      state: { ...surface.state, input0: people },
    }).output0
  assert.equal(run(4), '90.00')
  assert.equal(run(6), '54.00')
  assert.equal(run(8), '40.50')
  const invalid = runTool('present_calculator', {
    ...calculator,
    calculations: [{ id: 'share', op: 'divide', left: 360, right: 'missing' }],
  })
  assert.equal(invalid.status, 'error')
  assert.equal(JSON.parse(invalid.content).issues[0].field, 'calculations.0.right')
})

test('supports labeled steps and closes each calculation before publishing it', () => {
  const stages = ['待申请', '已提交', '已确认']
  const result = runTool('present_steps', {
    title: '申请进度',
    summary: '从提交到确认的状态变化。',
    frames: [
      { values: stages, focus: [0], text: '准备资料。' },
      { values: stages, focus: [1], text: '等待确认。' },
      { values: stages, focus: [2], text: '收到确认。' },
    ],
  })
  assert.deepEqual(result.presentation.widgets[0].frames[1].values, stages)

  const index = new Map()
  const message = { id: 'a', role: 'assistant', status: 'pending', prefix: true, blocks: [] }
  let reply = applyEvent(
    message,
    {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'tool_use', id: 'part-1', name: 'present_calculator', input: {} },
    },
    1,
    index
  )
  const data = JSON.stringify(calculator)
  for (const part of [data.slice(0, 29), data.slice(29)]) {
    reply = applyEvent(
      reply,
      {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'input_json_delta', partial_json: part },
      },
      2,
      index
    )
  }
  assert.equal(reply.blocks[0].inputComplete, undefined)
  assert.equal(settleReply(reply, 'stopped', 2).blocks.length, 0)
  reply = applyEvent(reply, { type: 'content_block_stop', index: 0 }, 3, index)
  assert.equal(reply.blocks[0].inputComplete, true)
  assert.deepEqual(reply.blocks[0].input, calculator)
})

test('validates and repairs advanced native records after providing their format', () => {
  const format = call('get_custom_interface_format', {}, 'format')
  const [instructions] = resolvePresentationTools([format], availablePresentationTools([]), [])
  const prior = [format, instructions]
  const offered = availablePresentationTools(prior)
  assert.equal(
    offered.some(({ name }) => name === 'get_custom_interface_format'),
    false
  )
  assert.equal(
    offered.some(({ name }) => name === 'present_native_interface'),
    true
  )

  const native = {
    title: '地点关系',
    summary: '两个观测点的相对位置。',
    widgets: [
      {
        type: 'surface',
        root: 'unknown',
        nodes: [{ id: 'map', kind: 'map', label: '观测点', data: 'locations' }],
        state: {
          locations: {
            points: [
              { at: [34, 108], label: '甲' },
              { at: [35, 109], label: '乙' },
            ],
          },
        },
      },
    ],
  }
  const badCall = call('present_native_interface', native, 'bad')
  const [bad] = resolvePresentationTools([badCall], offered, prior)
  assert.equal(bad.status, 'error')
  assert.equal(bad.presentation, undefined)
  assert.equal(JSON.parse(bad.content).issues[0].field, 'widgets.0.root')
  const history = [...prior, badCall, bad]
  const fixed = { ...native, widgets: [{ ...native.widgets[0], root: 'map' }] }
  const [accepted] = resolvePresentationTools(
    [call('present_native_interface', fixed, 'fixed')],
    availablePresentationTools(history),
    history
  )
  assert.equal(accepted.status, 'ok')
  assert.equal(accepted.presentation?.widgets[0].type, 'surface')
})

test('continues from matching tool receipts and keeps completed presentations in the answer', () => {
  const question = { id: 'q', role: 'user', content: '我要怎么选？', files: [] }
  const tool = call('present_comparison', comparison)
  const [result] = resolvePresentationTools([tool], availablePresentationTools([]), [])
  const partial = {
    id: 'a',
    role: 'assistant',
    status: 'streaming',
    prefix: true,
    blocks: [
      { type: 'thinking', thinking: '比较花费和耗时。', signature: 'signed' },
      { type: 'text', text: '先看费用和耗时。' },
      tool,
      result,
    ],
  }
  const request = toToolContinuationMessages([], question, partial)
  assert.deepEqual(
    request.map((message) => message.role),
    ['user', 'assistant', 'user']
  )
  assert.equal(request[1].content[0].signature, 'signed')
  assert.equal(request[1].content.at(-1).id, result.tool_use_id)
  assert.equal(request[2].content[0].tool_use_id, tool.id)

  const reply = settleReply(
    {
      ...partial,
      blocks: [
        ...partial.blocks,
        { type: 'thinking', thinking: '整理最终建议。' },
        { type: 'text', text: '建议坐地铁。' },
      ],
    },
    'done',
    5
  )
  const view = buildReplyView(reply, false)
  assert.deepEqual(
    view.answer.parts.map((part) => part.type),
    ['markdown', 'activity', 'markdown']
  )
  assert.match(view.answer.text, /地铁在预算内/)
  const stopped = settleReply(
    { ...partial, blocks: [...partial.blocks, { type: 'text', text: '建议选' }] },
    'stopped',
    5
  )
  assert.equal(buildReplyView(stopped, false).answer.parts[1].type, 'activity')
  assert.equal(canContinueReply(stopped), true)
  assert.equal(canContinueReply({ ...reply, stopReason: 'max_tokens' }), true)
  const resumed = toToolContinuationMessages([], question, stopped)
  assert.deepEqual(resumed.slice(0, -1), request)
  assert.deepEqual(resumed.at(-1), {
    role: 'assistant',
    content: [{ type: 'text', text: '建议选' }],
  })
  const history = toRequestMessages([question, reply], { ...question, content: '还有什么选项？' })
  assert.deepEqual(
    history.map((message) => message.role),
    ['user', 'assistant', 'user']
  )
  assert.match(history[1].content.map((block) => block.text).join('\n'), /mychu-ui-v1/)
  assert.equal(settleReply({ ...partial, stopReason: 'refusal' }, 'done', 5).blocks.length, 0)
})

test('preserves numeric values and escapes text cells when copying CSV', () => {
  assert.equal(
    tableCsv(
      ['名称', '值'],
      [
        ['甲,"乙"', -4],
        ['行\n二', '=3+4'],
      ]
    ),
    '"名称","值"\r\n"甲,""乙""","-4"\r\n"行\n二","\'=3+4"'
  )
})
