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
  const glassDemo = query.get('case') === 'glass'
  const thinkingPreview = query.get('case') === 'thinking-preview'
  const reasoningSettings = query.get('case') === 'reasoning-settings'
  if (query.get('view') === 'standalone') {
    localStorage.setItem('chat-demo:api-key', 'replay-local-only')
    localStorage.setItem('chat-demo:locale', 'zh-CN')
  } else {
    window.__MYCHU__ = {
      embedded: true,
      apiKey: 'replay-local-only',
      theme: query.get('theme') === 'dark' ? 'dark' : 'light',
      themeSeed: '#305D85',
      showBack: glassDemo,
    }
    const bridge = new EventTarget()
    const balanceMode = query.get('balance')
    let balanceRequests = 0
    bridge.postMessage = (data) => {
      const { id, method, params } = JSON.parse(data)
      let response
      let delay = 0
      switch (method) {
        case 'balance.get': {
          balanceRequests += 1
          document.documentElement.dataset.replayBalanceRequests = String(balanceRequests)
          delay = balanceMode ? 1800 : 0
          const failed =
            (balanceMode === 'retry' && balanceRequests === 1) ||
            (balanceMode === 'slow' && balanceRequests === 3)
          const totalBalance = balanceMode === 'slow' && balanceRequests > 1 ? '28.42' : '28.60'
          response = failed
            ? { id, ok: false, error: { code: 'replay_balance_unavailable' } }
            : { id, ok: true, result: { totalBalance } }
          break
        }
        case 'host.openDeepSeekSettings':
          document.documentElement.dataset.replayHostSettings = 'opened'
          response = { id, ok: true, result: true }
          break
        case 'host.close':
          document.documentElement.dataset.replayHostBack = 'pressed'
          response = { id, ok: true, result: true }
          break
        case 'files.save': {
          // Keep exports downloadable in a browser without a native file picker.
          const bytes = Uint8Array.from(atob(params.base64), (character) => character.charCodeAt(0))
          const url = URL.createObjectURL(new Blob([bytes], { type: params.mime }))
          const link = document.createElement('a')
          link.href = url
          link.download = params.name
          link.click()
          setTimeout(() => URL.revokeObjectURL(url), 1000)
          response = { id, ok: true, result: true }
          break
        }
        default:
          response = { id, ok: false, error: { code: 'replay_unsupported_method' } }
      }
      const deliver = () => {
        bridge.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(response) }))
      }
      if (delay) setTimeout(deliver, delay)
      else queueMicrotask(deliver)
    }
    window.MyCHUBridge ??= bridge
  }
  const fetchReal = window.fetch
  window.fetch = (url, options) => {
    if (!String(url).endsWith('/anthropic/v1/messages')) return fetchReal(url, options)
    const request = JSON.parse(options.body)
    const { system, tools, messages, thinking } = request
    const interactive = system.includes('## Component Signatures') && system.includes('@Set')
    const inline = system.includes('## Inline Mode')
    const fullDocument =
      system.startsWith('Each new reply must be a single valid OpenUI Lang program') ||
      system.includes('\n\nEach new reply must be a single valid OpenUI Lang program')
    const last = messages.filter((message) => message.role === 'user').at(-1)
    const question = JSON.stringify(last)
    const continuing = messages.at(-1)?.role === 'assistant'
    const needsContinuation = reasoningSettings && question.includes('续写验证')
    if (reasoningSettings) {
      document.documentElement.dataset.replayGeneration = JSON.stringify({
        model: request.model,
        maxTokens: request.max_tokens,
        thinking: thinking.type,
        effort: request.output_config?.effort ?? null,
        sampling: ['temperature', 'top_p', 'top_k', 'presence_penalty', 'frequency_penalty'].filter(
          (key) => Object.hasOwn(request, key)
        ),
        continuing,
      })
    }
    const followup =
      typeof last?.content === 'string' && last.content.startsWith('按当前费用继续安排')
    const malformed = question.includes('异常')
    const chart = question.includes('图表')
    const lorentz = question.includes('洛伦兹力')
    const interference = question.includes('薄膜干涉')
    const simpleAnswer = /谷歌的英文是什[么麼]/.test(question)
      ? ['谷歌的英文是 ', '**Google**。']
      : /一周有[几幾]天/.test(question)
        ? ['一周有七天。']
        : null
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
    const lorentzLab = [
      'root = Col([Title("洛伦兹力实验"), Text("粒子向右运动，磁场方向从速度方向逆时针量起。"), Text("电荷符号"), charge, Text("速度与磁场的夹角"), angle, speed, field, result, plot, reset])',
      '$charge = "positive"',
      '$angle = "90"',
      '$speed = 3',
      '$field = 2',
      'charge = SegmentedControl($charge, [{value: "positive", label: "正电荷"}, {value: "negative", label: "负电荷"}], true)',
      'angle = SegmentedControl($angle, [{value: "0", label: "0°"}, {value: "30", label: "30°"}, {value: "90", label: "90°"}, {value: "180", label: "180°"}], true)',
      'speed = Slider($speed, 0, 6, 1, "速度", " m/s")',
      'field = Slider($field, 0, 3, 0.5, "磁感应强度", " T")',
      'peak = $speed * $field',
      'fraction = $angle == "90" ? 1 : ($angle == "30" ? 0.5 : 0)',
      'force = peak * fraction',
      'direction = force == 0 ? "无磁力" : ($charge == "positive" ? "⊙ 垂直纸面向外" : "⊗ 垂直纸面向内")',
      'result = Card([Text("磁力大小"), Text(force + " μN", "lg"), Text(direction)], "soft")',
      'plot = Chart("bar", [{angle: "0°", "磁力（μN）": 0}, {angle: "30°", "磁力（μN）": peak * 0.5}, {angle: "90°", "磁力（μN）": peak}, {angle: "180°", "磁力（μN）": 0}], "angle", ["磁力（μN）"], "number", false, 168)',
      'reset = Button("恢复初始值", @Reset($charge, $angle, $speed, $field), "outline")',
    ]
    const lorentzIntro =
      '同学，先看洛伦兹力的磁场部分。带电粒子在磁场中运动时，磁力为 $\\vec F_B = q\\,\\vec v \\times \\vec B$，大小为 $|q|vB\\sin\\theta$。磁力垂直于速度，只改变运动方向。有电场时，总洛伦兹力还要加上电场力 $q\\vec E$。\n\n'
    const lorentzOutro =
      '\n\n判断方向时，右手四指从 $\\vec v$ 转向 $\\vec B$，拇指指向正电荷的受力方向。换成负电荷，方向反过来。实验取 $|q| = 1\\,\\mu\\mathrm{C}$。试着把夹角从 90° 切到 30°，磁力会减半。角度为 0° 或 180° 时，磁力为零。'
    const interferenceDiagram = [
      'root = Col([Title("劈尖薄膜干涉"), Card([Title("为什么条纹等间距", "md"), diagram, Text("膜厚随水平距离线性增长。邻近条纹对应相同的膜厚差。")])])',
      'diagram = Svg([film, substrate, surface, f1, f2, f3, thickness, origin, spacing], "0 0 280 160", "劈尖薄膜和等间距干涉条纹")',
      'film = Polygon("20,120 242,22 242,120", "#dcebf8", "#abc8e3", 1.5)',
      'substrate = Polygon("20,120 242,82 242,120", "#efe9df")',
      'surface = Line(20, 120, 254, 20, "#769dc0", 2)',
      'f1 = Line(103, 98, 103, 130, "#8257dc", 2)',
      'f2 = Line(142, 90, 142, 130, "#8257dc", 2)',
      'f3 = Line(181, 82, 181, 130, "#8257dc", 2)',
      'thickness = SvgText("膜厚 e 线性增大", 174, 68, 12, "ink", "middle")',
      'origin = SvgText("棱边 e=0", 20, 140, 12, "#333", "start")',
      'spacing = SvgText("间距 Δx", 142, 148, 12, "#8257dc", "middle")',
    ].join('\n')
    const glassControls = [
      'root = Col([Title("材质回放"), Popover("查看示例", [Text("弹层正文")]), Select($color, ["蓝色", "绿色", "紫色"], "主题预览"), slides])',
      '$color = "蓝色"',
      'slides = Carousel([Card([Text("第一张卡片")]), Card([Text("第二张卡片")]), Card([Text("第三张卡片")])], 220)',
    ].join('\n')
    const program = glassDemo
      ? glassControls
      : interference
        ? interferenceDiagram
        : chart
          ? comparison
          : calculator
    document.documentElement.dataset.replayPrompt = interactive ? 'openui' : 'markdown'
    document.documentElement.dataset.replayRequests = String(
      Number(document.documentElement.dataset.replayRequests ?? 0) + 1
    )
    if (!tools.every((tool) => tool.type?.startsWith('deepseek_'))) {
      return Promise.resolve(new Response('Unexpected client tool', { status: 422 }))
    }
    const fullProgram = lorentz
      ? [
          lorentzLab[0]
            .replace('Text("粒子向右运动', 'intro, formula, Text("粒子向右运动')
            .replace('reset])', 'reset, conclusion])'),
          'intro = Text("同学，磁力垂直于速度，只改变运动方向。有电场时，还要加上电场力。")',
          `formula = Math(${JSON.stringify(String.raw`\vec F_B = q\,\vec v \times \vec B,\quad |F_B| = |q|vB\sin\theta`)})`,
          ...lorentzLab.slice(1),
          'conclusion = Text("右手四指从速度转向磁场，拇指指向正电荷的受力方向。负电荷方向相反。实验取电荷量绝对值为 1 μC。夹角从 90° 调到 30° 时，磁力减半。")',
        ].join('\n')
      : program
    const gaussDeltas =
      interactive && !inline && question.includes('高斯定理')
        ? [
            '高斯定理说明，穿过闭合曲面的净电通量与曲面包围的净电荷成正比。\n\n',
            'root = Col([Title("高斯定理"), Slider($charge, 0, 6, 1, "净电荷"), flux])\n',
            '$charge = 2\nflux = Text("归一化电通量 " + $charge)',
          ]
        : null
    const reasoning = thinkingPreview
      ? [
          '第01行：确认问题里的已知条件。',
          '第02行：找出需要求解的量。',
          '第03行：检查单位是否统一。',
          '第04行：把固定费用列出来。',
          '第05行：把每人的费用列出来。',
          '第06行：区分总额与人均值。',
          '第07行：代入默认参与人数。',
          '第08行：验证总额计算。',
          '第09行：准备可调的人数输入。',
          '第10行：核对变化后的结果。',
          '第11行：补充同一公式的解释。',
          '第12行：说明如何使用滑块。',
        ]
      : gaussDeltas
        ? ['先说明净电荷与电通量的关系，再给出可调的例子。']
        : []
    const thinkingEvents =
      reasoning.length && thinking?.type === 'enabled'
        ? [
            {
              type: 'content_block_start',
              index: 0,
              content_block: { type: 'thinking', thinking: '' },
            },
            ...reasoning.map((text, index) => ({
              type: 'content_block_delta',
              index: 0,
              delta: {
                type: 'thinking_delta',
                thinking: index ? '\n' + text : text,
              },
            })),
            {
              type: 'content_block_delta',
              index: 0,
              delta: { type: 'signature_delta', signature: 'mock' },
            },
            { type: 'content_block_stop', index: 0 },
          ]
        : []
    const textAnswer = followup ? ['已按当前控件值继续安排。'] : simpleAnswer
    const malformedDocument = question.includes('保留故障')
      ? calculator.replace('])\n$qty', ', missing])\n$qty')
      : question.includes('普通文本')
        ? '这段普通文字没有 OpenUI 程序。'
        : 'root = MissingComponent("不可渲染")'
    const deltas = textAnswer
      ? fullDocument
        ? [`root = Col([Markdown(${JSON.stringify(textAnswer.join(''))})])`]
        : textAnswer
      : interactive && !inline
        ? malformed
          ? [malformedDocument]
          : question.includes('围栏')
            ? [fence + 'openui\n', fullProgram.slice(0, 280), fullProgram.slice(280), '\n' + fence]
            : [fullProgram.slice(0, 8), fullProgram.slice(8, 280), fullProgram.slice(280)]
        : interactive && lorentz && !malformed
          ? [
              lorentzIntro,
              opening.slice(0, 9),
              opening.slice(9) + lorentzLab.slice(0, 8).join('\n') + '\n',
              lorentzLab.slice(8).join('\n') + '\n' + fence,
              lorentzOutro,
            ]
          : interactive
            ? [
                chart ? '按通勤时间比较。\n\n' : '固定费 30 元，每人 12 元。\n\n',
                opening.slice(0, 9),
                opening.slice(9) +
                  (malformed ? 'root = Col([MissingComponent(' : program + '\n' + fence),
                malformed
                  ? ''
                  : chart
                    ? '\n\n示例中地铁快 16 分钟。'
                    : '\n\n确认参与人数后再安排预算。',
              ]
            : lorentz
              ? [lorentzIntro, lorentzOutro.trimStart()]
              : ['一周有七天。']
    const textIndex = thinkingEvents.length ? 1 : 0
    const replyDeltas = needsContinuation
      ? [continuing ? fullProgram.slice(280) : fullProgram.slice(0, 280)]
      : (gaussDeltas ?? deltas)
    const events = [
      { type: 'message_start', message: { id: 'mock', content: [] } },
      ...thinkingEvents,
      { type: 'content_block_start', index: textIndex, content_block: { type: 'text', text: '' } },
      ...replyDeltas.filter(Boolean).map((text) => ({
        type: 'content_block_delta',
        index: textIndex,
        delta: { type: 'text_delta', text },
      })),
      { type: 'content_block_stop', index: textIndex },
      {
        type: 'message_delta',
        delta: {
          stop_reason: needsContinuation && !continuing ? 'max_tokens' : 'end_turn',
          title: lorentz
            ? '讲解洛伦兹力 · 互动回放'
            : interference
              ? '薄膜干涉 · 示意图回放'
              : '工作坊费用回放',
        },
      },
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
          const delay = event.type === 'content_block_delta' ? 250 : 20
          timer = setTimeout(
            next,
            thinkingPreview && event.delta?.type === 'thinking_delta' ? 650 : delay
          )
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
