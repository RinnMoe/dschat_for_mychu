import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'

register('./ts-resolve-loader.mjs', import.meta.url)

const {
  AGENT_SYSTEM_INSTRUCTIONS,
  clientToolSchemas,
  evaluateMathExpression,
  executeClientTool,
} = await import('../src/services/agent/tools.ts')
const {
  applyEvent,
  getPendingToolUses,
  mergeUsage,
  toToolContinuationMessages,
} = await import('../src/services/chat/reply.ts')
const { buildReplyView } = await import('../src/services/chat/view.ts')
const { computeConversationStats } = await import('../src/services/chat/stats.ts')

const ctx = { signal: new AbortController().signal, sessionId: 's1', stepIndex: 0 }

test('calculate tool evaluates arithmetic safely and rejects invalid expressions', async () => {
  assert.equal(evaluateMathExpression('360 * 0.9 / 6'), 54)
  assert.equal(evaluateMathExpression('-2^2 + pow(3, 2) + min(10, 4, 8)'), 9)

  const ok = await executeClientTool('calculate', { expression: '(100 + 25) / 4', precision: 2 }, ctx)
  assert.equal(ok.status, 'ok')
  assert.equal(ok.output.result, 31.25)
  assert.equal(ok.output.formatted, '31.25')

  const divZero = await executeClientTool('calculate', { expression: '1 / 0' }, ctx)
  assert.equal(divZero.status, 'error')

  const badIdent = await executeClientTool('calculate', { expression: 'process.exit(1)' }, ctx)
  assert.equal(badIdent.status, 'error')
})

test('get_current_time, plan_steps, and validate_openui handle valid and invalid inputs', async () => {
  const timeRes = await executeClientTool(
    'get_current_time',
    { offset_days: 7, target_date: '2026-12-31' },
    ctx
  )
  assert.equal(timeRes.status, 'ok')
  assert.match(String(timeRes.output.localDate), /^\d{4}-\d{2}-\d{2}$/)
  assert.match(String(timeRes.output.offsetDate), /^\d{4}-\d{2}-\d{2}$/)
  assert.equal(typeof timeRes.output.daysUntilTarget, 'number')

  const badDate = await executeClientTool('get_current_time', { target_date: '2026-02-31' }, ctx)
  assert.equal(badDate.status, 'error')

  const plan = await executeClientTool(
    'plan_steps',
    {
      summary: '方案步骤',
      steps: [
        { title: '获取当前时间', status: 'done' },
        { title: '计算结果', status: 'in_progress' },
      ],
    },
    ctx
  )
  assert.equal(plan.status, 'ok')
  assert.equal(plan.output.steps.length, 2)

  const validUi = await executeClientTool(
    'validate_openui',
    { program: 'root = Col([Markdown("已完成校验")])' },
    ctx
  )
  assert.equal(validUi.status, 'ok')
  assert.equal(validUi.output.valid, true)
  assert.equal(validUi.output.issue, null)

  const invalidUi = await executeClientTool(
    'validate_openui',
    { program: 'root = Col([MissingRef])' },
    ctx
  )
  assert.equal(invalidUi.status, 'ok')
  assert.equal(invalidUi.output.valid, false)
  assert.ok(invalidUi.output.issue)

  assert.equal(clientToolSchemas().length, 4)
  assert.ok(AGENT_SYSTEM_INSTRUCTIONS.includes('OpenUI Lang'))
})

test('multi-step protocol helpers filter orphaned tool_use and sum usage', () => {
  let reply = {
    id: 'a1',
    role: 'assistant',
    createdAt: 1000,
    startedAt: 1000,
    model: 'deepseek-flash',
    thinking: true,
    prefix: true,
    status: 'streaming',
    blocks: [],
  }
  const indexes = new Map()
  reply = applyEvent(
    reply,
    { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
    1010,
    indexes
  )
  reply = applyEvent(
    reply,
    { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: '先算一下' } },
    1020,
    indexes
  )
  reply = applyEvent(
    reply,
    { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig-1' } },
    1030,
    indexes
  )
  reply = applyEvent(reply, { type: 'content_block_stop', index: 0 }, 1040, indexes)
  reply = applyEvent(
    reply,
    { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '我先算一下。' } },
    1050,
    indexes
  )
  reply = applyEvent(reply, { type: 'content_block_stop', index: 1 }, 1060, indexes)
  reply = applyEvent(
    reply,
    {
      type: 'content_block_start',
      index: 2,
      content_block: { type: 'tool_use', id: 'tool-1', name: 'calculate', input: {} },
    },
    1070,
    indexes
  )
  reply = applyEvent(
    reply,
    {
      type: 'content_block_delta',
      index: 2,
      delta: { type: 'input_json_delta', partial_json: '{"expression":"6*7"}' },
    },
    1080,
    indexes
  )
  reply = applyEvent(reply, { type: 'content_block_stop', index: 2 }, 1090, indexes)

  assert.equal(getPendingToolUses(reply.blocks).length, 1)

  reply.blocks.push({
    type: 'tool_result',
    tool_use_id: 'tool-1',
    content: '{"result":42}',
    status: 'ok',
  })
  // Also simulate an orphan unanswered tool_use (e.g. stopped mid-step)
  reply.blocks.push({
    type: 'tool_use',
    id: 'orphan-tool',
    name: 'calculate',
    input: { expression: '1+1' },
  })
  assert.equal(getPendingToolUses(reply.blocks).length, 1)

  const question = { id: 'u1', role: 'user', content: '6*7是多少', files: [], createdAt: 900 }
  const params = toToolContinuationMessages([], question, reply)
  assert.equal(params.at(-1)?.role, 'user')
  const assistantTurn = params.find((msg) => msg.role === 'assistant')
  assert.ok(Array.isArray(assistantTurn?.content))
  assert.equal(
    assistantTurn.content.some((block) => block.type === 'tool_use' && block.id === 'orphan-tool'),
    false
  )
  assert.equal(
    assistantTurn.content.some((block) => block.type === 'tool_use' && block.id === 'tool-1'),
    true
  )

  const summed = mergeUsage(
    { input_tokens: 100, cache_creation_input_tokens: 10, cache_read_input_tokens: 20, output_tokens: 30 },
    { input_tokens: 150, cache_creation_input_tokens: 0, cache_read_input_tokens: 50, output_tokens: 40 }
  )
  assert.deepEqual(summed, {
    input_tokens: 250,
    cache_creation_input_tokens: 10,
    cache_read_input_tokens: 70,
    output_tokens: 70,
  })
})

test('buildReplyView preserves chronological segments and stats aggregates multi-step fields', () => {
  const user = { id: 'u1', role: 'user', content: '帮我算', files: [], createdAt: 100 }
  const reply = {
    id: 'a1',
    role: 'assistant',
    createdAt: 200,
    startedAt: 200,
    firstTokenAt: 400,
    endedAt: 1200,
    model: 'deepseek-flash',
    thinking: true,
    openUi: true,
    openUiFormat: 'raw-document',
    prefix: true,
    status: 'done',
    stepCount: 2,
    toolMs: 15,
    usage: { input_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 50, output_tokens: 40 },
    totalUsage: {
      input_tokens: 300,
      cache_creation_input_tokens: 10,
      cache_read_input_tokens: 50,
      output_tokens: 70,
    },
    blocks: [
      { type: 'thinking', thinking: '思考一', startedAt: 210, endedAt: 300 },
      { type: 'text', text: '正在计算。' },
      { type: 'tool_use', id: 'c1', name: 'calculate', input: { expression: '2+3' } },
      { type: 'tool_result', tool_use_id: 'c1', content: '{"formatted":"5"}', status: 'ok' },
      { type: 'thinking', thinking: '思考二', startedAt: 400, endedAt: 500 },
      { type: 'text', text: 'root = Col([Markdown("结果是 5")])' },
    ],
  }

  const view = buildReplyView(reply, false)
  assert.deepEqual(
    view.segments.map((s) => s.type),
    ['thinking', 'text', 'client_tool', 'thinking', 'text']
  )
  assert.equal(view.segments[1].isFinal, false)
  assert.equal(view.segments[4].isFinal, true)
  assert.equal(view.segments[2].status, 'done')

  const stats = computeConversationStats({
    id: 's1',
    title: '算术',
    createdAt: 100,
    updatedAt: 1200,
    messages: [user, reply],
  })
  assert.equal(stats.rounds, 1)
  assert.equal(stats.steps, 2)
  assert.equal(stats.toolMs, 15)
  assert.equal(stats.totalTokens, 300 + 10 + 50 + 70)
  assert.equal(stats.contextUsedTokens, 200 + 50)
})
