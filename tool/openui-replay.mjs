import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

const dist = new URL('../dist/', import.meta.url)
await readFile(new URL('index.html', dist), 'utf8')
const port = Number(process.argv[2]) || 8103
const types = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.woff2': 'font/woff2',
}

const bootstrap = () => {
  const query = new URLSearchParams(location.search)
  if (query.get('view') === 'standalone') {
    localStorage.setItem('chat-demo:api-key', 'replay-local-only')
    localStorage.setItem('chat-demo:locale', 'zh-CN')
  } else {
    window.__MYCHU__ = {
      embedded: true,
      apiKey: 'replay-local-only',
      interactiveRepliesEnabled: query.get('enabled') === '1',
      theme: query.get('theme') === 'dark' ? 'dark' : 'light',
      themeSeed: '#305D85',
    }
  }
  const fetchReal = window.fetch
  window.fetch = (url, options) => {
    if (!String(url).endsWith('/anthropic/v1/messages')) return fetchReal(url, options)
    const { system, tools, messages } = JSON.parse(options.body)
    const interactive = system.includes('## Inline Mode') && system.includes('@Set')
    const last = messages.filter((message) => message.role === 'user').at(-1)
    const question = JSON.stringify(last)
    const malformed = question.includes('异常')
    const chart = question.includes('图表')
    const fence = String.fromCharCode(96).repeat(3)
    const opening = fence + 'openui-lang\n'
    const calculator = [
      'root = Col([Title("工作坊费用"), Slider($qty, 1, 12, 1, "人数"), total, Button("重置", @Reset($qty)), Button("继续讨论", @ToAssistant("按当前费用继续安排"))])',
      '$qty = 3',
      'total = Text("合计 " + @Round(30 + $qty * 12) + " 元")',
    ].join('\n')
    const comparison = [
      'root = Col([Title("交通方式"), Icon("train-front"), Table(["方式", "分钟"], [["公交", 48], ["地铁", 32]]), Chart("bar", [{option:"公交",minutes:48},{option:"地铁",minutes:32}], "option", ["minutes"])])',
    ].join('\n')
    const program = chart ? comparison : calculator
    document.documentElement.dataset.replayPrompt = interactive ? 'openui' : 'markdown'
    document.documentElement.dataset.replayRequests = String(
      Number(document.documentElement.dataset.replayRequests ?? 0) + 1
    )
    if (!tools.every((tool) => tool.type?.startsWith('deepseek_'))) {
      return Promise.resolve(new Response('Unexpected client tool', { status: 422 }))
    }
    const deltas = interactive
      ? [
          chart ? '按通勤时间比较。\n\n' : '固定费 30 元，每人 12 元。\n\n',
          opening.slice(0, 9),
          opening.slice(9) + (malformed ? 'root = Col([MissingComponent(' : program + '\n' + fence),
          malformed ? '' : chart ? '\n\n示例中地铁快 16 分钟。' : '\n\n确认参与人数后再安排预算。',
        ]
      : ['一周有七天。']
    const events = [
      { type: 'message_start', message: { id: 'mock', content: [] } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      ...deltas.filter(Boolean).map((text) => ({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text },
      })),
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn', title: '工作坊费用回放' } },
      { type: 'message_stop' },
    ]
    const encoder = new TextEncoder()
    let timer
    const body = new ReadableStream({
      start(controller) {
        let i = 0
        const next = () => {
          if (i === events.length) {
            controller.close()
            return
          }
          const event = events[i++]
          controller.enqueue(encoder.encode('data: ' + JSON.stringify(event) + '\n\n'))
          timer = setTimeout(next, event.type === 'content_block_delta' ? 250 : 20)
        }
        options.signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer)
            controller.error(options.signal.reason)
          },
          { once: true }
        )
        next()
      },
      cancel() {
        clearTimeout(timer)
      },
    })
    return Promise.resolve(new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }))
  }
}

createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname
  response.setHeader('Cache-Control', 'no-store')
  if (path === '/') {
    response.setHeader('Content-Type', 'text/html; charset=utf-8')
    const index = await readFile(new URL('index.html', dist), 'utf8')
    response.end(index.replace('<script defer', '<script src="/replay.js"></script><script defer'))
    return
  }
  if (path === '/replay.js') {
    response.setHeader('Content-Type', 'text/javascript; charset=utf-8')
    response.end('(' + bootstrap.toString() + ')()')
    return
  }
  if (!/^\/static\/[\w./-]+$/.test(path) || path.split('/').includes('..')) {
    response.writeHead(404).end()
    return
  }
  try {
    const bytes = await readFile(new URL(path.slice(1), dist))
    response.setHeader('Content-Type', types[extname(path)] ?? 'application/octet-stream')
    response.end(bytes)
  } catch {
    response.writeHead(404).end()
  }
}).listen(port, '127.0.0.1', () => console.log('OpenUI replay on http://127.0.0.1:' + port))
