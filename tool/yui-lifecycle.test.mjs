import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'

register('./ts-resolve-loader.mjs', import.meta.url)
// Only replace the IndexedDB boundary. Exercise the real branch store, request
// serialization, title controller and HTTP client with a recording fetch.
const db = `
  export const saveSession = async s => { globalThis.saved = structuredClone(s) }
  export const loadSession = async () => structuredClone(globalThis.saved)
  export const loadFile = async () => null
  export const reportStorageError = () => e => { throw e }
`
register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(name, context, next) {
    if (name === './db.js' && context.parentURL.endsWith('/chat/store.ts')) {
      return { shortCircuit: true, url: '${'data:text/javascript,' + encodeURIComponent(db)}' }
    }
    return next(name, context)
  }
`))
globalThis.__API_ORIGIN__ = 'https://mock.invalid'
globalThis.document = { visibilityState: 'hidden' }
globalThis.cancelAnimationFrame = () => {}
const store = await import('../src/services/chat/store.ts')
const { useSettings } = await import('../src/services/settings.ts')
const { normalizeSession } = await import('../src/services/chat/branches.ts')
const { callHost } = await import('../src/mychu/bridge.ts')
const { serverToolsForContext } = await import('../src/services/chat/queryPolicy.ts')
const state = store.useChatStore
const question = id => ({ role: 'user', id, content: id, files: [], createdAt: 1 })
const reply = (id, blocks = []) => ({
  id, role: 'assistant', prefix: true, status: 'done', stopReason: 'max_tokens', createdAt: 1,
  blocks: [...blocks, { type: 'text', text: 'reply' }],
})
const campus = [
  { type: 'tool_use', name: 'mychu_schedule_day', id: 'c', input: { date: 'today' } },
  { type: 'tool_result', tool_use_id: 'c', status: 'ok', content: '{"course":"private"}' },
]
const reset = (meta = {}) => {
  const session = normalizeSession({
    id: 's', title: 'Legacy', createdAt: 1, updatedAt: 1, ...meta,
    messages: [question('u'), reply('a', campus), question('next'), reply('last')],
  })
  state.setState({ activeId: 's', ready: true, sessions: [session], sessionCache: { s: session } })
  useSettings.setState({ apiKey: 'mock', search: true, conversationTitles: true, reasoningMode: 'off' })
  return session
}
const wait = async predicate => {
  for (let i = 0; i < 300; i++) {
    if (predicate()) return
    await sleep(10)
  }
  assert.fail('timed out')
}
const done = () => wait(() => !state.getState().streaming.s)
const stop = () => new Response('event: message_stop\ndata: {"type":"message_stop"}\n\n', {
  headers: { 'Content-Type': 'text/event-stream' },
})
const web = body => body.tools.filter(t => t.name.startsWith('deepseek_')).map(t => t.name)
test('historical results stay in DeepSeek context but block both network tools on every path', async t => {
  const bodies = []
  let retry = false
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    const body = JSON.parse(init.body)
    bodies.push(body)
    if (retry) {
      retry = false
      return Response.json({ error: { message: 'file data not found for file_id' } }, { status: 400 })
    }
    return stop()
  })
  reset()
  store.continueReply('s', 'last')
  await done()
  store.regenerateReply('s', 'last')
  await done()
  store.editMessage('s', 'next', 'edit')
  await done()
  store.sendOpenUiFollowup('s', 'follow up')
  await done()
  const cached = structuredClone(globalThis.saved)
  state.setState({ activeId: null, sessionCache: {} })
  store.selectSession('s')
  await wait(() => state.getState().sessionCache.s)
  store.sendOpenUiFollowup('s', 'restart')
  await done()
  const sess = reset()
  sess.messages[2].files = [{ id: 'f', serverId: 'old', name: 'a.txt', isImage: false }]
  retry = true
  store.regenerateReply('s', 'last')
  await done()
  assert.equal(bodies.length, 7)
  for (const body of bodies) {
    assert.equal(body.stream, true)
    assert.deepEqual(web(body), [])
    assert.match(JSON.stringify(body.messages), /private/)
  }
  assert.equal(cached.title, 'Legacy')
  store.editMessage('s', 'u', 'unrelated branch')
  await done()
  assert.deepEqual(web(bodies.at(-1)), ['deepseek_read_url', 'deepseek_web_search'])
  store.selectMessageVersion('s', 'u')
  store.sendOpenUiFollowup('s', 'return')
  await done()
  assert.deepEqual(web(bodies.at(-1)), [])
  assert.match(JSON.stringify(bodies.at(-1).messages), /private/)
})
test('offline tool names and orphan results fail closed, ordinary tools keep network settings', () => {
  const msg = name => [{ role: 'assistant', content: [{ ...campus[0], name }] }]
  assert.deepEqual(serverToolsForContext(msg('mychu_retired'), true), [])
  assert.deepEqual(serverToolsForContext([{ role: 'user', content: [campus[1]] }], true), [])
  assert.equal(serverToolsForContext(msg('calculate'), false).length, 1)
  assert.equal(serverToolsForContext(msg('mychu_feedback_list'), true).length, 2)
  assert.deepEqual(
    serverToolsForContext(
      [{ role: 'user', content: 'next' }],
      true,
      { ...reply('a2'), campusData: true }
    ),
    []
  )
})
test('omitted campus query rounds still keep derived replies isolated from network tools', async t => {
  const bodies = []
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    bodies.push(JSON.parse(init.body))
    return stop()
  })
  const emptyAttachmentUser = {
    role: 'user',
    id: 'u-file',
    content: '',
    files: [{ id: 'img1', serverId: null, name: 'a.png', size: 1, isImage: true, mimeType: 'image/png' }],
    createdAt: 1,
  }
  const derivedReply = reply('a2')
  const session = normalizeSession({
    id: 's', title: 'Legacy', createdAt: 1, updatedAt: 1,
    messages: [emptyAttachmentUser, reply('a1', campus), question('u2'), derivedReply],
  })
  state.setState({ activeId: 's', ready: true, sessions: [session], sessionCache: { s: session } })
  useSettings.setState({ apiKey: 'mock', search: true, conversationTitles: true, reasoningMode: 'off' })

  store.sendOpenUiFollowup('s', 'follow up')
  await done()
  assert.equal(bodies.length, 1)
  assert.deepEqual(web(bodies[0]), [])
  assert.doesNotMatch(JSON.stringify(bodies[0].messages), /mychu_schedule_day/)

  const lastId = store.useChatStore.getState().sessionCache.s.messages.at(-1).id
  assert.equal(store.useChatStore.getState().sessionCache.s.messages.at(-1).campusData, true)
  store.continueReply('s', lastId)
  await done()
  store.regenerateReply('s', lastId)
  await done()
  store.editMessage('s', 'u2', 'derived edit')
  await done()
  for (const body of bodies) {
    assert.deepEqual(web(body), [])
  }

  // Persisted campusData keeps a derived reply isolated even when the original campus round is absent.
  const onlyDerived = normalizeSession({
    id: 's', title: 'Legacy', createdAt: 1, updatedAt: 1,
    messages: [question('u2'), { ...reply('a2'), campusData: true }],
  })
  state.setState({ activeId: 's', ready: true, sessions: [onlyDerived], sessionCache: { s: onlyDerived } })
  store.continueReply('s', 'a2')
  await done()
  store.sendOpenUiFollowup('s', 'after persisted provenance')
  await done()
  assert.deepEqual(web(bodies.at(-2)), [])
  assert.deepEqual(web(bodies.at(-1)), [])

  // Unusable or interrupted campus rounds (error/refusal/template/unanswered tool_use) also isolate derived turns.
  for (const badCampusReply of [
    { ...reply('a1', campus), status: 'error' },
    { ...reply('a1', campus), stopReason: 'refusal' },
    { id: 'a1', role: 'assistant', prefix: true, status: 'done', createdAt: 1, blocks: [campus[0], { type: 'text', text: 'tmpl', isTemplate: true }] },
    { id: 'a1', role: 'assistant', prefix: true, status: 'stopped', createdAt: 1, blocks: [campus[0], { type: 'text', text: 'partial' }] },
  ]) {
    const sBad = normalizeSession({
      id: 's', title: 'Legacy', createdAt: 1, updatedAt: 1,
      messages: [question('u1'), badCampusReply, question('u2'), reply('a2')],
    })
    state.setState({ activeId: 's', ready: true, sessions: [sBad], sessionCache: { s: sBad } })
    store.sendOpenUiFollowup('s', 'after omitted campus reply')
    await done()
    assert.deepEqual(web(bodies.at(-1)), [])
  }

  // Ordinary non-campus tools in an omitted round do not disable network tools, and branching before campus keeps them.
  const safeTool = [
    { type: 'tool_use', name: 'mychu_feedback_list', id: 'fb1', input: {} },
    { type: 'tool_result', tool_use_id: 'fb1', status: 'ok', content: '{}' },
  ]
  const ordinary = normalizeSession({
    id: 's', title: 'Legacy', createdAt: 1, updatedAt: 1,
    messages: [emptyAttachmentUser, reply('a1', safeTool), question('u2'), reply('a2')],
  })
  state.setState({ activeId: 's', ready: true, sessions: [ordinary], sessionCache: { s: ordinary } })
  store.sendOpenUiFollowup('s', 'ordinary followup')
  await done()
  assert.deepEqual(web(bodies.at(-1)), ['deepseek_read_url', 'deepseek_web_search'])
  assert.equal(store.useChatStore.getState().sessionCache.s.messages.at(-1).campusData, undefined)

  const branchReset = normalizeSession({
    id: 's', title: 'Legacy', createdAt: 1, updatedAt: 1,
    messages: [question('u1'), reply('a1', campus)],
  })
  state.setState({ activeId: 's', ready: true, sessions: [branchReset], sessionCache: { s: branchReset } })
  store.editMessage('s', 'u1', 'clean branch')
  await done()
  assert.deepEqual(web(bodies.at(-1)), ['deepseek_read_url', 'deepseek_web_search'])
})
test('manual rename wins against a late title response, even if transport ignores abort', async t => {
  reset({ titleSource: 'generated' })
  let finish
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    if (JSON.parse(init.body).stream) return stop()
    return new Promise(resolve => { finish = () => resolve(Response.json({
      stop_reason: 'end_turn', content: [{ type: 'text', text: 'late' }],
    })) })
  })
  const pending = store.refreshSessionTitle('s')
  await wait(() => finish)
  store.renameSession('s', 'mine')
  finish()
  assert.equal(await pending, 'cancelled')
  assert.equal(globalThis.saved.title, 'mine')
  assert.equal(state.getState().sessionCache.s.titleSource, 'manual')
})
test('automatic update cannot replace a rename and legacy titles require explicit refresh', async t => {
  let finish
  let titleCalls = 0
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    const payload = JSON.parse(init.body)
    if (payload.stream) return stop()
    titleCalls++
    return new Promise(resolve => { finish = () => resolve(Response.json({
      stop_reason: 'end_turn', content: [{ type: 'text', text: 'updated' }],
    })) })
  })
  reset()
  store.sendOpenUiFollowup('s', 'legacy')
  await done()
  assert.equal(titleCalls, 0)
  const refresh = store.refreshSessionTitle('s')
  await wait(() => finish)
  finish()
  assert.equal(await refresh, 'updated')
  assert.equal(globalThis.saved.title, 'updated')
  finish = undefined
  store.sendOpenUiFollowup('s', 'new prompt')
  await wait(() => finish)
  store.renameSession('s', 'custom')
  finish()
  await done()
  await sleep(0)
  assert.equal(globalThis.saved.title, 'custom')
  assert.equal(globalThis.saved.titleSource, 'manual')
  assert.equal(titleCalls, 2)
})
test('bridge forwards abort, timeout and pagehide exactly once and ignores late replies', async () => {
  const posted = []
  const target = new EventTarget()
  globalThis.addEventListener = target.addEventListener.bind(target)
  globalThis.removeEventListener = target.removeEventListener.bind(target)
  let receive
  globalThis.MyCHUBridge = {
    addEventListener: (_, cb) => { receive = cb },
    postMessage: data => posted.push(JSON.parse(data)),
  }
  for (const mode of ['abort', 'timeout', 'pagehide', 'success']) {
    posted.length = 0
    const controller = new AbortController()
    const promise = callHost('tool.query', {}, { signal: controller.signal, timeoutMs: mode === 'timeout' ? 2 : 5000 })
    const { id, deadline } = posted[0]
    assert.ok(Number.isFinite(deadline))
    const respond = () => receive({ data: JSON.stringify({ id, ok: true, result: 42 }) })
    if (mode === 'abort') controller.abort()
    if (mode === 'pagehide') target.dispatchEvent(new Event('pagehide'))
    if (mode === 'success') {
      respond()
      assert.equal(await promise, 42)
    } else {
      await assert.rejects(promise, /host_timeout|aborted/)
      assert.equal(posted[1].method, 'tool.query.cancel')
      assert.equal(posted[1].params.requestId, id)
    }
    respond()
    controller.abort()
    assert.equal(posted.length, mode === 'success' ? 1 : 2)
  }
})
