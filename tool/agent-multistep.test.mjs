import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'

register('./ts-resolve-loader.mjs', import.meta.url)

const {
  COMPOSE_OPENUI_TOOL_NAME,
  FEEDBACK_LIST_TOOL_NAME,
  FEEDBACK_SUBMIT_TOOL_NAME,
  clientToolSchemas,
  evaluateMathExpression,
  executeClientTool,
} = await import('../src/services/agent/tools.ts')
const { buildMainSystemPrompt } = await import('../src/services/agent/prompt.ts')
const {
  USER_IDENTITY_WRITE_ENABLED,
  readUserIdentity,
  resetUserIdentity,
  writeUserIdentity,
} = await import('../src/services/agent/userIdentity.ts')
const {
  applyEvent,
  getPendingToolUses,
  mergeUsage,
  toRequestMessages,
  toToolContinuationMessages,
} = await import('../src/services/chat/reply.ts')
const { buildReplyView } = await import('../src/services/chat/view.ts')
const { computeConversationStats } = await import('../src/services/chat/stats.ts')
const { createLatestReminder } = await import('../src/services/chat/latestReminder.ts')
const { AUDIO_CONSTRAINT_FALLBACKS, acquireAudioStream } = await import('../src/services/speech/recorder.ts')
const { openUiWorkerInstructions } = await import('../src/services/openui/library.ts')
const { DEFAULT_REASONING_EFFORT } = await import('../src/services/api/types.ts')
const { resolveInitialReasoningMode, resolveInitialSearch } = await import('../src/services/settings.ts')

const ctx = { signal: new AbortController().signal, sessionId: 's1', stepIndex: 0 }

const createMemoryStorage = () => {
  const map = new Map()
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, String(v))
    },
    removeItem: (k) => {
      map.delete(k)
    },
  }
}

test('only trusted embedded query descriptors extend model tools', async (t) => {
  const before = globalThis.__MYCHU__
  t.after(() => { globalThis.__MYCHU__ = before })
  const name = 'mychu_demo_lookup'
  const schema = {
    name, description: 'Lookup',
    input_schema: {
      type: 'object', properties: { term: { type: 'string' } },
      required: ['term'], additionalProperties: false,
    },
  }
  const item = { ...schema, title: '查询', icon: 'book', method: 'unsafe' }
  const queries = [item, item, null, { ...item, name: FEEDBACK_SUBMIT_TOOL_NAME },
    { ...item, name: 'calculate' }, { ...item, name: 'mychu_invalid', input_schema: {} }]
  for (const config of [{}, { embedded: true, bridgeMode: 'limited' }, { embedded: false, bridgeMode: 'full' }]) {
    globalThis.__MYCHU__ = { ...config, queries }
    assert.equal(clientToolSchemas([]).some(tool => tool.name === name), false)
    assert.equal((await executeClientTool(name, {}, ctx)).status, 'error')
  }
  globalThis.__MYCHU__ = { embedded: true, bridgeMode: 'full', queries }
  assert.deepEqual(clientToolSchemas([]).filter(tool => tool.description === 'Lookup'), [schema])
  const calls = []
  const input = { term: '高数' }
  const result = await executeClientTool(name, input, {
    ...ctx, callHostImpl: async (method, params, options) => {
      calls.push([method, params, options.signal])
      return { summary: 'ok' }
    },
  })
  assert.deepEqual(calls, [['tool.query', { name, input }, ctx.signal]])
  assert.deepEqual(result, { status: 'ok', output: { summary: 'ok' } })
})

test('all host queries share cancellation, refusal and unavailable handling', async (t) => {
  const before = globalThis.__MYCHU__
  t.after(() => { globalThis.__MYCHU__ = before })
  for (const name of ['mychu_schedule_day', 'mychu_calendar_current', 'mychu_exams_current']) {
    globalThis.__MYCHU__ = { embedded: true, bridgeMode: 'full', queries: [{
      name, title: '查询', description: '查询',
      input_schema: { type: 'object', properties: {}, additionalProperties: false },
    }] }
    for (const output of [{ cancelled: true }, { cancelled: true, denied: true }, { error: 'login_required' }]) {
      assert.deepEqual(await executeClientTool(name, {}, { ...ctx, callHostImpl: async () => output }),
        { status: output.error ? 'error' : 'ok', output })
    }
    assert.deepEqual(await executeClientTool(name, {}, {
      ...ctx, callHostImpl: async () => { throw new Error('internal') },
    }), { status: 'error', output: { error: 'unavailable' } })
    assert.deepEqual((await executeClientTool(name, {}, { ...ctx, signal: AbortSignal.abort() })).output,
      { error: 'Aborted' })
  }
})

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

test('user_identity reads host role/campus dynamically, omits removed fields, and gates writes', async () => {
  assert.equal(USER_IDENTITY_WRITE_ENABLED, false)

  const storage = createMemoryStorage()
  const embeddedNoHost = readUserIdentity({ embedded: true, storage, hostIdentity: null })
  assert.equal(embeddedNoHost.writeEnabled, false)
  assert.equal(embeddedNoHost.profile.school, '长安大学')
  assert.equal(embeddedNoHost.profile.region, '陕西西安')
  assert.equal(embeddedNoHost.profile.role, null)
  assert.equal(embeddedNoHost.profile.campus, null)
  assert.equal('addressAs' in embeddedNoHost.profile, false)
  assert.equal('app' in embeddedNoHost.profile, false)
  assert.equal('entry' in embeddedNoHost.profile, false)

  const embeddedWithHost = readUserIdentity({
    embedded: true,
    storage,
    hostIdentity: { role: '研究生', campus: '渭水校区' },
  })
  assert.equal(embeddedWithHost.profile.role, '研究生')
  assert.equal(embeddedWithHost.profile.campus, '渭水校区')

  const standaloneRead = readUserIdentity({
    embedded: false,
    storage,
    hostIdentity: { role: '本科生', campus: '渭水校区' },
  })
  assert.equal(standaloneRead.profile.school, null)
  assert.equal(standaloneRead.profile.role, null)
  assert.equal(standaloneRead.profile.campus, null)
  assert.equal(standaloneRead.profile.region, null)
  assert.deepEqual(standaloneRead.profile.notes, [])

  const identitySchema = clientToolSchemas().find((item) => item.name === 'user_identity')
  const fieldProps = identitySchema?.input_schema?.properties?.fields?.properties ?? {}
  assert.equal('addressAs' in fieldProps, false)
  assert.equal('app' in fieldProps, false)
  assert.equal('entry' in fieldProps, false)

  const disabledWrite = writeUserIdentity({ college: '信息工程学院' }, undefined, {
    embedded: true,
    storage,
    hostIdentity: { role: '本科生', campus: '渭水校区' },
  })
  assert.equal(disabledWrite.ok, false)
  assert.equal(disabledWrite.disabled, true)
  assert.equal(readUserIdentity({ embedded: true, storage }).profile.college, null)

  const toolRead = await executeClientTool('user_identity', { action: 'read' }, ctx)
  assert.equal(toolRead.status, 'ok')
  assert.equal(toolRead.output.action, 'read')
  assert.equal(toolRead.output.writeEnabled, false)

  const toolUpdate = await executeClientTool(
    'user_identity',
    { action: 'update', fields: { campus: '南校区' } },
    ctx
  )
  assert.equal(toolUpdate.status, 'error')
  assert.equal(toolUpdate.output.disabled, true)

  const enabledWrite = writeUserIdentity(
    { college: '信息工程学院', grade: '大二', notes: ['喜欢早睡'] },
    undefined,
    {
      embedded: true,
      storage,
      writeEnabled: true,
      hostIdentity: { role: '本科生', campus: '渭水校区' },
    }
  )
  assert.equal(enabledWrite.ok, true)
  assert.equal(enabledWrite.profile.role, '本科生')
  assert.equal(enabledWrite.profile.campus, '渭水校区')
  assert.equal(enabledWrite.profile.college, '信息工程学院')
  assert.equal(enabledWrite.profile.grade, '大二')
  assert.deepEqual(enabledWrite.profile.notes, ['喜欢早睡'])

  const persisted = readUserIdentity({
    embedded: true,
    storage,
    writeEnabled: true,
    hostIdentity: { role: '本科生', campus: '渭水校区' },
  })
  assert.equal(persisted.profile.college, '信息工程学院')
  assert.equal(persisted.profile.school, '长安大学')

  const cleared = writeUserIdentity({}, ['grade', 'notes'], {
    embedded: true,
    storage,
    writeEnabled: true,
    hostIdentity: { role: '本科生', campus: '渭水校区' },
  })
  assert.equal(cleared.ok, true)
  assert.equal(cleared.profile.grade, null)
  assert.deepEqual(cleared.profile.notes, [])
  assert.equal(cleared.profile.college, '信息工程学院')

  resetUserIdentity({ storage })
  assert.equal(readUserIdentity({ embedded: true, storage }).profile.college, null)
})

test('main system prompts guide user_identity and proactive compose_openui while worker stays decoupled', () => {
  for (const embedded of [true, false]) {
    const prompt = buildMainSystemPrompt(embedded)
    assert.ok(prompt.includes('user_identity'))
    assert.ok(prompt.includes(COMPOSE_OPENUI_TOOL_NAME))
    assert.equal(prompt.includes('长安大学'), false)
    assert.equal(prompt.includes('同学'), false)
    assert.equal(prompt.includes('OpenUI Lang'), false)
    assert.equal(prompt.includes('get_current_time'), false)
    assert.equal(prompt.includes('calculate'), false)
    assert.equal(prompt.includes('plan_steps'), false)
  }

  const baseSchemas = clientToolSchemas([])
  assert.deepEqual(
    baseSchemas.map((item) => item.name),
    ['user_identity', 'get_current_time', 'calculate', 'plan_steps', COMPOSE_OPENUI_TOOL_NAME]
  )

  const withFeedback = clientToolSchemas(['feedback.list', 'feedback.submit'])
  assert.deepEqual(
    withFeedback.map((item) => item.name),
    [
      'user_identity',
      'get_current_time',
      'calculate',
      'plan_steps',
      COMPOSE_OPENUI_TOOL_NAME,
      FEEDBACK_LIST_TOOL_NAME,
      FEEDBACK_SUBMIT_TOOL_NAME,
    ]
  )

  const workerPrompt = openUiWorkerInstructions()
  assert.ok(workerPrompt.startsWith('You are a dedicated OpenUI Lang UI generator.'))
  assert.equal(workerPrompt.includes('长安大学'), false)
  assert.equal(workerPrompt.includes('MyCHU'), false)
  assert.equal(workerPrompt.includes('campus'), false)
})

test('get_current_time and plan_steps handle valid and invalid inputs', async () => {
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
})

test('multi-step protocol helpers filter orphaned tool_use, preserve user/assistant alternation, and sum usage', () => {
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

  // Verify terminal compose_openui historical turn keeps strict user/assistant alternation for the next round
  const uiRoundUser = { id: 'u-ui', role: 'user', content: '画一个分压计算器', files: [], createdAt: 1000 }
  const uiRoundReply = {
    id: 'a-ui',
    role: 'assistant',
    createdAt: 1100,
    model: 'deepseek-flash',
    openUi: true,
    openUiFormat: 'tool',
    prefix: true,
    status: 'done',
    stopReason: 'end_turn',
    blocks: [
      { type: 'text', text: '下面给出公式与说明，并附带交互计算器。' },
      {
        type: 'tool_use',
        id: 'ui-call-1',
        name: 'compose_openui',
        input: { title: '分压计算器', instructions: 'Build a voltage divider calculator' },
      },
      {
        type: 'openui_widget',
        tool_use_id: 'ui-call-1',
        title: '分压计算器',
        phase: 'done',
        program: 'root = Col([Text("ok")])',
      },
      {
        type: 'tool_result',
        tool_use_id: 'ui-call-1',
        content: '{"rendered":true,"title":"分压计算器"}',
        status: 'ok',
      },
    ],
  }
  const followUpUser = { id: 'u-next', role: 'user', content: '再解释一下负载效应', files: [], createdAt: 2000 }
  const nextReq = toRequestMessages([uiRoundUser, uiRoundReply], followUpUser)
  const roles = nextReq.filter((m) => m.role !== 'latest_reminder').map((m) => m.role)
  assert.deepEqual(roles, ['user', 'assistant', 'user', 'assistant', 'user'])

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

test('buildReplyView maps compose_openui and openui_widget cleanly and stats aggregates multi-step fields', () => {
  const user = { id: 'u1', role: 'user', content: '帮我算并做个滑块', files: [], createdAt: 100 }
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
    openUiFormat: 'tool',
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
      { type: 'text', text: '结果是 5。' },
      {
        type: 'tool_use',
        id: 'ui-1',
        name: 'compose_openui',
        input: { title: '滑块工具', instructions: 'slider' },
      },
      {
        type: 'openui_widget',
        tool_use_id: 'ui-1',
        title: '滑块工具',
        phase: 'done',
        program: 'root = Col([Markdown("结果是 5")])',
      },
      {
        type: 'tool_result',
        tool_use_id: 'ui-1',
        content: '{"rendered":true}',
        status: 'ok',
      },
    ],
  }

  const view = buildReplyView(reply, false)
  assert.deepEqual(
    view.segments.map((s) => s.type),
    ['thinking', 'text', 'client_tool', 'thinking', 'text', 'openui_widget']
  )
  assert.equal(view.segments[1].isFinal, false)
  assert.equal(view.segments[4].isFinal, false)
  assert.equal(view.segments[2].status, 'done')
  assert.equal(view.segments[5].phase, 'done')
  assert.equal(view.segments[5].program, 'root = Col([Markdown("结果是 5")])')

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

test('createLatestReminder outputs 5 comma-separated fields expected by DeepSeek', () => {
  const sample = new Date(2026, 11, 1, 9, 5, 30)
  const expectedWeekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(sample)

  const appResult = createLatestReminder({ locale: 'zh-CN' }, sample, true)
  const appParts = appResult.split(',')
  assert.equal(appParts.length, 5)
  assert.equal(appParts[0], '2026-12-01')
  assert.equal(appParts[1], expectedWeekday)
  assert.equal(appParts[2], '')
  assert.equal(appParts[3], 'App')
  assert.ok(appParts[4].length > 0)
  assert.equal(appResult.includes('陕西西安'), false)

  const webResult = createLatestReminder({ locale: 'zh-CN' }, sample, false)
  const webParts = webResult.split(',')
  assert.equal(webParts.length, 5)
  assert.equal(webParts[2], '')
  assert.equal(webParts[3], 'Web')
  assert.ok(webParts[4].length > 0)
})

test('mychu_feedback_list and mychu_feedback_submit validate inputs and handle host responses', async () => {
  const calls = []
  const listRes = await executeClientTool(
    FEEDBACK_LIST_TOOL_NAME,
    { query: '课表', category: '新功能', mine: true, limit: 5 },
    {
      ...ctx,
      callHostImpl: async (method, params) => {
        calls.push({ method, params })
        return { totalMatched: 1, count: 1, proposals: [{ id: 'p1', title: '新功能#1 课表导出' }] }
      },
    }
  )
  assert.equal(listRes.status, 'ok')
  assert.equal(listRes.output.count, 1)
  assert.equal(calls[0].method, 'tool.feedback.list')
  assert.equal(calls[0].params.query, '课表')

  const badLimit = await executeClientTool(FEEDBACK_LIST_TOOL_NAME, { limit: 99 }, ctx)
  assert.equal(badLimit.status, 'error')

  const shortTitle = await executeClientTool(
    FEEDBACK_SUBMIT_TOOL_NAME,
    { visibility: 'public', title: 'ab', content: '希望支持这个功能' },
    ctx
  )
  assert.equal(shortTitle.status, 'error')

  const shortContent = await executeClientTool(
    FEEDBACK_SUBMIT_TOOL_NAME,
    { visibility: 'private', content: 'hi' },
    ctx
  )
  assert.equal(shortContent.status, 'error')

  let submittedPayload
  const publicOk = await executeClientTool(
    FEEDBACK_SUBMIT_TOOL_NAME,
    {
      visibility: 'public',
      title: '新功能# 课表桌面小组件',
      content: '希望增加支持本周课程的桌面小组件。',
      contact: '123456@example.com',
    },
    {
      ...ctx,
      callHostImpl: async (method, params) => {
        submittedPayload = { method, params }
        return { submitted: true, visibility: 'public', pendingReview: true }
      },
    }
  )
  assert.equal(publicOk.status, 'ok')
  assert.equal(submittedPayload.method, 'tool.feedback.submit')
  assert.equal('contact' in submittedPayload.params, false)

  const cancelled = await executeClientTool(
    FEEDBACK_SUBMIT_TOOL_NAME,
    { visibility: 'public', title: '新功能# 测试取消', content: '用户会在弹窗点取消。' },
    {
      ...ctx,
      callHostImpl: async () => ({ submitted: false, cancelled: true, message: '用户取消了提交。' }),
    }
  )
  assert.equal(cancelled.status, 'ok')
  assert.equal(cancelled.output.cancelled, true)

  const gateError = await executeClientTool(
    FEEDBACK_SUBMIT_TOOL_NAME,
    { visibility: 'private', category: 'bug', content: '反馈遇到问题。' },
    {
      ...ctx,
      callHostImpl: async () => ({ submitted: false, error: 'agreement_or_remote_disabled' }),
    }
  )
  assert.equal(gateError.status, 'error')
})

test('acquireAudioStream falls back across audio constraints on retryable errors only', async () => {
  const fakeStream = { getTracks: () => [] }

  const calls1 = []
  const stream1 = await acquireAudioStream(async (constraints) => {
    calls1.push(constraints)
    if (calls1.length === 1) {
      throw new DOMException('Could not start audio source', 'NotReadableError')
    }
    return fakeStream
  })
  assert.equal(stream1, fakeStream)
  assert.deepEqual(calls1, AUDIO_CONSTRAINT_FALLBACKS.slice(0, 2))

  const calls2 = []
  const stream2 = await acquireAudioStream(async (constraints) => {
    calls2.push(constraints)
    if (calls2.length === 1) {
      throw new DOMException('Aborted', 'AbortError')
    }
    if (calls2.length === 2) {
      throw new DOMException('Overconstrained', 'OverconstrainedError')
    }
    return fakeStream
  })
  assert.equal(stream2, fakeStream)
  assert.deepEqual(calls2, AUDIO_CONSTRAINT_FALLBACKS)

  const calls3 = []
  await assert.rejects(
    () =>
      acquireAudioStream(async (constraints) => {
        calls3.push(constraints)
        throw new DOMException('Permission denied', 'NotAllowedError')
      }),
    (error) => error instanceof DOMException && error.name === 'NotAllowedError'
  )
  assert.equal(calls3.length, 1)
})

test('default toggles enable search and low-effort thinking while preserving explicit preferences', () => {
  assert.equal(DEFAULT_REASONING_EFFORT, 'low')
  assert.equal(resolveInitialReasoningMode(null, null), 'low')
  assert.equal(resolveInitialReasoningMode(null, 'true'), 'low')
  assert.equal(resolveInitialReasoningMode(null, 'false'), 'off')
  assert.equal(resolveInitialReasoningMode('off', null), 'off')
  assert.equal(resolveInitialReasoningMode('high', null), 'high')
  assert.equal(resolveInitialReasoningMode('max', null), 'max')

  assert.equal(resolveInitialSearch(null), true)
  assert.equal(resolveInitialSearch('true'), true)
  assert.equal(resolveInitialSearch('false'), false)
})
