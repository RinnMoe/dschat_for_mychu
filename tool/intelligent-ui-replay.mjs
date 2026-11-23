import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = fileURLToPath(new URL('../dist', import.meta.url))
const fence = String.fromCharCode(96).repeat(3)
const open = fence + 'mychu-ui-v1\n'
const close = '\n' + fence + '\n\n'
const line = (record) => JSON.stringify(record) + '\n'
const start = (renderer, title, summary) => open + line({ type: 'start', renderer, title, summary })
const native = (title, summary, data) =>
  start('native', title, summary) + line(data).trimEnd() + close
const theme = {
  light: ['#f6f3f9', '#eeecf5', '#201d2a', '#544f62', '#d4cfe0', '#5c4ba3'],
  dark: ['#15131d', '#221e2e', '#ebe6f6', '#c9c1da', '#50485f', '#c8b6ff'],
}

const compare = [
  '按预算和学习时长比较三个方案。\n\n',
  native('方案对比', '方案乙成本最低。方案甲最接近目标时长。', {
    type: 'table',
    columns: ['学习方案', '每周预算（元）', '预计投入（小时）', '包含辅导与答疑'],
    rows: [
      ['甲', 80, 5, '每周一次'],
      ['乙', 60, 4, '线上答疑'],
      ['丙', 105, 7, '两次练习课'],
    ],
    source: '数据来自示例',
  }),
  '按预算偏差看，方案丙超出目标最多。\n\n',
  native('相对预算目标', '甲低 10 元、乙低 30 元、丙高 15 元。', {
    type: 'bar',
    data: [
      { label: '甲', value: -10 },
      { label: '乙', value: -30 },
      { label: '丙', value: 15 },
    ],
    unit: '元',
    source: '以 90 元为目标',
  }),
  '优先控制成本时选方案乙。',
]

function sandbox(title, summary, markup, source) {
  return [
    start('sandbox', title, summary),
    line({
      type: 'css',
      value:
        'label {display:grid;gap:.35rem;margin-bottom:.75rem} .result {padding:.65rem;border-radius:.7rem;background:var(--surface);color:var(--accent)} [data-active=true] {font-weight:800;color:var(--accent)} .controls {display:flex;gap:.45rem;flex-wrap:wrap}',
    }),
    ...markup.map((value) => line({ type: 'html', value })),
    line({ type: 'jsFunctions', value: source }).trimEnd(),
    close,
  ]
}

const split = [
  '总额 180 元，先扣除折扣，再按人数平摊。\n\n',
  ...sandbox(
    '聚餐分账',
    '默认 3 人、不打折，每人 60 元。调整人数和折扣可重新计算。',
    [
      '<label>人数<input type="number" min="1" max="20" value="3" data-action="people"></label>',
      '<label>折扣（%）<input type="range" min="0" max="60" value="0" data-action="discount"></label>',
      '<p class="result">每人 <output data-output="total" aria-live="polite">60.00 元</output></p>',
    ],
    'function update(state, action) { let people=state.people??3, discount=state.discount??0; if (action.name==="people") people=Math.min(20,Math.max(1,Number(action.value)||1)); if(action.name==="discount") discount=Math.min(60,Math.max(0,Number(action.value)||0)); return {state:{people,discount},patches:[{type:"text",key:"total",value:(180*(1-discount/100)/people).toFixed(2)+" 元"}]}; }'
  ),
  '折扣仅应用于这笔示例总额。',
]

const lesson = [
  '在有序数列 2、4、8、10、16 中查找 10。\n\n',
  ...sandbox(
    '二分查找',
    '先比较中点 8，再向右查找 10。可以逐步检查每次比较。',
    [
      '<svg viewBox="0 0 300 38" role="img" aria-label="有序数列 2、4、8、10、16"><rect width="300" height="38" rx="8" fill="var(--surface)"></rect><g fill="var(--ink)" text-anchor="middle"><text y="25" x="30">2</text><text y="25" x="90">4</text><text y="25" x="150">8</text><text y="25" x="210">10</text><text y="25" x="270">16</text></g></svg>',
      '<p><b data-output="step" aria-live="polite">步骤 1 / 3 · 比较中点 8</b></p>',
      '<div class="controls"><button data-action="prev">上一步</button><button data-action="next">下一步</button><button data-action="reset">重置</button></div>',
    ],
    'function update(state, action) { let step=state.step??0; if(action.name==="prev")step=Math.max(0,step-1); if(action.name==="next")step=Math.min(2,step+1); if(action.name==="reset")step=0; const text=["步骤 1 / 3 · 比较中点 8","步骤 2 / 3 · 缩小到右半边","步骤 3 / 3 · 找到 10"]; return {state:{step},patches:[{type:"text",key:"step",value:text[step]}]}; }'
  ),
  '每次比较把剩余搜索范围缩小一半。',
]

const dashboard = [
  '先按时间范围查看增长，再切换统计指标。\n\n',
  native('MyCHU 数据概览', '切换时间范围和指标，可以比较活跃用户与访问次数。', {
    type: 'dashboard',
    metrics: [
      { id: 'users', label: '活跃用户', unit: '人' },
      { id: 'visits', label: '访问次数', unit: '次' },
    ],
    periods: [
      {
        label: '7天',
        points: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
        series: [
          { metric: 'users', values: [120, 165, 142, 210, 248, 286, 340] },
          { metric: 'visits', values: [305, 410, 370, 500, 601, 668, 810] },
        ],
      },
      {
        label: '月度',
        points: ['第1周', '第2周', '第3周', '第4周'],
        series: [
          { metric: 'users', values: [240, 290, 380, 460] },
          { metric: 'visits', values: [580, 590, 780, 920] },
        ],
      },
      {
        label: '年度',
        points: ['第一季度', '第二季度', '第三季度', '第四季度'],
        series: [
          { metric: 'users', values: [0, 920, 1150, 1380] },
          { metric: 'visits', values: [1100, 3200, 3800, 5100] },
        ],
      },
    ],
    source: '模拟数据，不代表真实 MyCHU 统计',
  }),
  '以上指标和图表共用当前筛选的数据。',
]

const bubble = [
  '观察相邻元素如何比较与交换。\n\n',
  native('冒泡排序可视化', '从左到右比较相邻元素。可以播放、快进或换一组数组。', {
    type: 'timeline',
    algorithm: 'bubbleSort',
    values: [42, 17, 68, 9, 25, 53, 34],
  }),
]

const wan = [
  '用线路数量、单条带宽和利用率估算聚合总吞吐量。\n\n',
  ...sandbox(
    '多 WAN 聚合容量模拟器',
    '默认 3 条线路，每条 20 Mbps，利用率 90%，估算总吞吐量为 54 Mbps。',
    [
      '<label>WAN 线路数量 <output data-output="linesLabel">3 条</output><input type="range" aria-label="WAN 线路数量" min="1" max="5" value="3" data-action="lines" data-output="lines"></label>',
      '<label>每条线路带宽 <output data-output="speedLabel">20 Mbps</output><input type="range" aria-label="每条线路带宽" min="10" max="100" step="5" value="20" data-action="speed" data-output="speed"></label>',
      '<label>估算有效利用率 <output data-output="utilLabel">90%</output><input type="range" aria-label="估算有效利用率" min="30" max="100" value="90" data-action="util" data-output="util"></label>',
      '<p class="result">估算聚合总吞吐量 <output data-output="throughput" aria-live="polite">54.0 Mbps</output></p><button data-action="reset">重置参数</button>',
    ],
    'function update(state, action) {const defaults={lines:3,speed:20,util:90}; const next=action.name==="reset"?defaults:{...defaults,...state}; if(Object.keys(defaults).includes(action.name))next[action.name]=Number(action.value); const {lines,speed,util}=next; const patches=[{type:"text",key:"linesLabel",value:lines+" 条"},{type:"text",key:"speedLabel",value:speed+" Mbps"},{type:"text",key:"utilLabel",value:util+"%"},{type:"text",key:"throughput",value:(lines*speed*util/100).toFixed(1)+" Mbps"}]; if(action.name==="reset"){for(const key of Object.keys(defaults))patches.push({type:"value",key,value:String(defaults[key])});} return {state:next,patches};}'
  ),
  '估算值适用于按连接分流的总容量。',
]

const scenarios = [
  native('继续探索', '选一个场景，直接让助手生成下一条互动回答。', {
    type: 'followup',
    options: [
      { label: '增长数据仪表盘', prompt: '生成一份增长数据仪表盘。' },
      { label: '冒泡排序演示', prompt: '继续演示冒泡排序。' },
      { label: '多 WAN 容量估算', prompt: '生成多 WAN 聚合容量估算。' },
    ],
    allowCustom: true,
  }),
]

const surface = (title, summary, spec) => native(title, summary, { type: 'surface', ...spec })

const meter = {
  type: 'surface',
  root: 'main',
  nodes: [
    { id: 'main', kind: 'stack', children: ['hours', 'results', 'draw', 'table'] },
    {
      id: 'hours',
      kind: 'field',
      label: '每天照明时长',
      control: 'range',
      bind: 'hours',
      min: 1,
      max: 10,
      step: 1,
    },
    { id: 'results', kind: 'row', children: ['energy', 'cost'] },
    { id: 'energy', kind: 'metric', label: '月耗电量', value: { bind: 'energy' }, unit: 'kWh' },
    { id: 'cost', kind: 'metric', label: '月电费', value: { bind: 'cost' }, unit: '元' },
    { id: 'draw', kind: 'plot', label: '改造前后耗电量', data: 'plot' },
    {
      id: 'table',
      kind: 'table',
      label: '照明设备',
      columns: ['设备', '原设备月耗电量', '改造后月耗电量', '月节约电量', '计量单位'],
      rows: 'rows',
      search: true,
      csv: true,
    },
  ],
  state: {
    hours: 2,
    energy: 12,
    cost: 6,
    rows: [
      ['走廊', 4.8, 2.4, 2.4, 'kWh'],
      ['教室', 7.2, 3.6, 3.6, 'kWh'],
    ],
    plot: {
      type: 'bar',
      labels: ['走廊', '教室'],
      series: [
        { label: '原设备', values: [4.8, 7.2] },
        { label: '新设备', values: [2.4, 3.6] },
      ],
    },
  },
  program:
    'function update(state){const before=[state.hours*2.4,state.hours*3.6].map(x=>Math.round(x*10)/10); const energy=Math.round((before[0]+before[1])*10)/10; return {...state,energy,cost:energy*0.5,rows:state.rows.map(([name],i)=>[name,before[i],before[i]/2,before[i]/2,"kWh"]),plot:{...state.plot,series:[{label:"原设备",values:before},{label:"新设备",values:before.map(n=>n/2)}]}}}',
}

const visit = {
  root: 'main',
  nodes: [
    {
      id: 'main',
      kind: 'stack',
      children: ['team', 'date', 'topic', 'notes', 'notify', 'summary', 'row'],
    },
    { id: 'team', kind: 'field', label: '参访团队', control: 'text', bind: 'team', required: true },
    { id: 'date', kind: 'field', label: '参访日期', control: 'date', bind: 'date', required: true },
    {
      id: 'topic',
      kind: 'field',
      label: '讨论主题',
      control: 'select',
      bind: 'topic',
      options: [
        { label: '光学', value: '光学' },
        { label: '材料', value: '材料' },
      ],
    },
    { id: 'notes', kind: 'field', label: '备注', control: 'textarea', bind: 'notes' },
    { id: 'notify', kind: 'field', label: '包含提醒', control: 'checkbox', bind: 'notify' },
    { id: 'summary', kind: 'text', value: { bind: 'summary' } },
    { id: 'row', kind: 'row', children: ['continue', 'copy', 'reset'] },
    {
      id: 'copy',
      kind: 'button',
      label: '复制参访摘要',
      action: { type: 'copy', text: { bind: 'summary' } },
    },
    {
      id: 'continue',
      kind: 'button',
      label: '发送给助手完善',
      action: { type: 'sendPrompt', text: { bind: 'summary' } },
    },
    { id: 'reset', kind: 'button', label: '清空修改', action: { type: 'reset' } },
  ],
  state: { team: '', date: '2026-12-02', topic: '光学', notes: '', notify: true, summary: '' },
  program:
    'function update(s){return {...s,summary:s.team+"将于"+s.date+"参访，讨论"+s.topic+"。"+s.notes+(s.notify?"请带记录本。":"")}}',
}

const views = {
  root: 'main',
  nodes: [
    { id: 'main', kind: 'stack', children: ['map', 'scene', 'media'] },
    { id: 'map', kind: 'map', label: '弗拉格斯塔夫观测点', data: 'map' },
    { id: 'scene', kind: 'scene', label: '望远镜结构', data: 'scene' },
    { id: 'media', kind: 'gallery', label: '观测资料', data: 'media' },
  ],
  state: {
    map: {
      points: [
        { at: [35.2029, -111.6645], label: '洛厄尔天文台', detail: '城市山脊观测站' },
        { at: [34.7444, -111.4222], label: '安德森台地', detail: '暗夜观测点' },
      ],
      route: [
        [35.2029, -111.6645],
        [34.7444, -111.4222],
      ],
      source: '示意连线',
    },
    scene: {
      objects: [
        { shape: 'cylinder', label: '底座', color: '#6169aa', size: [1.8, 0.25, 1.8] },
        {
          shape: 'box',
          label: '支架',
          color: '#92b466',
          position: [0, 0.65, 0],
          size: [0.2, 1.1, 0.3],
        },
        {
          shape: 'cylinder',
          label: '镜筒',
          color: '#b2668f',
          position: [0, 1.3, 0],
          rotation: [0, 0, 0.9],
          size: [0.5, 2.1, 0.5],
        },
      ],
      grid: true,
    },
    media: [
      {
        type: 'image',
        url: 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg',
        label: '图像浏览测试',
        credit: 'Wikimedia Commons',
      },
      {
        type: 'image',
        url: 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg',
        label: '第二项资料',
        credit: 'Wikimedia Commons',
      },
    ],
  },
}

const chartReview = [
  ['line', '近三次参访人数', ['周一', '周三', '周五'], [8, 12, 10]],
  ['pie', '报名来源', ['站内', '社群', '现场'], [8, 5, 3]],
  ['doughnut', '参访名额', ['已报名', '剩余'], [16, 8]],
  ['radar', '活动体验', ['内容', '讲解', '交通', '设备', '时间'], [5, 4, 3, 5, 4]],
]

const reviewNodes = [meter, visit, views].flatMap(({ nodes }, index) =>
  nodes.map((node) =>
    node.id === 'main' ? { ...node, id: ['estimate', 'form', 'explore'][index] } : node
  )
)
const review = {
  root: 'main',
  nodes: [
    {
      id: 'main',
      kind: 'stack',
      children: [
        'estimate',
        'plots',
        'form',
        'guestCount',
        'quickFill',
        'steps',
        'explore',
        'source',
        'rounds',
      ],
    },
    ...reviewNodes,
    { id: 'plots', kind: 'stack', children: chartReview.map(([kind]) => kind) },
    ...chartReview.map(([id, label]) => ({ id, kind: 'plot', label, data: id })),
    {
      id: 'guestCount',
      kind: 'field',
      label: '预计人数',
      control: 'number',
      bind: 'guests',
      min: 1,
      max: 30,
      step: 1,
    },
    {
      id: 'quickFill',
      kind: 'button',
      label: '填入一组示例',
      action: { type: 'dispatch', name: 'sample' },
    },
    { id: 'steps', kind: 'timeline', label: '现场流程', data: 'steps' },
    {
      id: 'source',
      kind: 'button',
      label: '查看视频来源',
      action: { type: 'openLink', url: 'https://commons.wikimedia.org/wiki/File:Bounce-ball.webm' },
    },
    { id: 'rounds', kind: 'metric', label: '播放计时', value: { bind: 'elapsed' }, unit: '秒' },
  ],
  state: {
    ...meter.state,
    ...visit.state,
    ...views.state,
    team: '天文社',
    guests: 6,
    elapsed: 0,
    steps: {
      type: 'timeline',
      frames: [
        { values: [1, 2, 3], focus: [0], text: '签到并核对人数。' },
        { values: [1, 2, 3], focus: [1], settled: [0], text: '介绍观测设备。' },
        { values: [1, 2, 3], focus: [2], settled: [0, 1], text: '轮流体验设备。' },
      ],
    },
    ...Object.fromEntries(
      chartReview.map(([type, label, labels, values]) => [
        type,
        { type, labels, series: [{ label, values }] },
      ])
    ),
    media: [
      views.state.media[0],
      {
        type: 'video',
        url: 'https://upload.wikimedia.org/wikipedia/commons/5/5c/Bounce-ball.webm',
        label: '弹跳动画',
        credit: 'Thecd3m · Wikimedia Commons · CC BY-SA 4.0',
      },
    ],
  },
  interval: 1000,
  program: [
    meter.program.replace('function update(', 'function estimate('),
    visit.program.replace('function update(', 'function summarize('),
    'function update(state, action) { if(action.name==="tick")return {...state,elapsed:state.elapsed+1}; if(action.name==="sample")state={...state,team:"物理兴趣小组",guests:12,hours:4}; const next=summarize(estimate(state)); return {...next,summary:next.summary+(Number.isFinite(next.guests)?" 预计 "+next.guests+" 人。":"")}; }',
  ].join('\n'),
}

const replayCases = {
  all: [
    '这是 Intelligent UI 控件检查用的完整回放，数据为示例。可以尝试排序、调整参数、切换图表筛选和操作观测设备。\n\n',
    ...compare,
    '\n\n',
    ...dashboard,
    '\n\n',
    surface('交互控件检查', '试算、统计图表、参访表单、分步演示、地图、三维和媒体。', review),
    ...lesson,
    '\n\n',
    ...scenarios,
  ],
  meter: [
    '可以调整照明时长。\n\n',
    surface('照明用电估算', '图表、表格和电费共用时长。', meter),
    '以上为示例数据。',
  ],
  visit: [
    '按字段整理参访信息。\n\n',
    surface('参访记录', '填写团队和参访安排，生成可复制摘要。', visit),
  ],
  views: [
    '按地点、结构和资料分组。\n\n',
    surface('观测点导览', '模型生成地点、镜筒结构和观测资料。', views),
  ],
}

const allDemos = [...dashboard, '\n\n', ...wan, '\n\n', ...bubble, '\n\n', ...scenarios]

const isolation = [
  '隔离检查。\n\n',
  ...sandbox(
    '隔离检查组件',
    '交互检查失败时显示这段摘要。',
    [
      '<p data-output="environment" aria-live="polite">检查中</p>',
      '<script>throw new Error("unexpected model script")</script><img src="/widget-probe"><a href="/widget-probe">应移除</a><button data-action="limit">测试时间上限</button><button data-followup="总结刚才的交互结果">整理结果</button><button data-link="https://www.usgs.gov/">打开资料</button>',
    ],
    'function update(state, action) { if(action.name==="limit"){while(true){}} return {state:{},patches:[{type:"text",key:"environment",value:[typeof fetch,typeof document,typeof localStorage,typeof parent,typeof __MYCHU__].join(" / ")}]}; }'
  ),
]

const interrupted = [
  compare[0],
  compare[1],
  start('sandbox', '未完成的学习演示', '先比较中点，再选择下一步。'),
  line({ type: 'html', value: '<p>预览·比较中点</p>' }),
]
const partialEnd = [close, '继续后已补全这段说明。']
const invalid = [
  '保留之前的解释。\n\n',
  start('native', '异常表格', '保留可读摘要。'),
  line({ type: 'table', columns: ['方案', '成本'], rows: [['甲']] }),
  close,
  '普通代码还可以显示：\n\n' + fence + 'js\nconsole.log("normal");\n' + fence,
]
const plain = ['一周有七天。']

const fareCalculation = {
  title: '同行分摊',
  summary: '均摊固定费用，人数变化时自动更新。',
  inputs: [{ id: 'people', label: '人数', initial: 2, min: 1, max: 4, step: 1 }],
  calculations: [{ id: 'per', op: 'divide', left: 24, right: 'people' }],
  outputs: [{ ref: 'per', label: '每人', unit: '元' }],
}
const toolPhases = [
  {
    text: '先比较可行的选项。',
    name: 'present_comparison',
    input: {
      title: '可行方案',
      summary: '公交便宜，地铁更快。',
      columns: ['方式', '时间（分钟）', '费用（元）'],
      rows: [
        ['公交', 48, 3],
        ['地铁', 32, 7],
      ],
      chart: { valueColumn: 1, unit: '分钟' },
    },
  },
  {
    name: 'present_calculator',
    input: {
      ...fareCalculation,
      calculations: [{ id: 'per', op: 'divide', left: 24, right: 'unknown' }],
    },
  },
  { name: 'present_calculator', input: fareCalculation },
  { text: '人数确定后，再按每人费用确认方案。' },
]

const browserScript =
  '(' +
  function (fixtures, colors, directCases, toolPhases) {
    const query = new URLSearchParams(location.search)
    const mode = query.get('theme') === 'dark' ? 'dark' : 'light'
    const [background, surface, ink, muted, line, accent] = colors[mode]
    const seed = query.get('seed')
    const replayAccent = seed && /^#[\da-f]{6}$/i.test(seed) ? seed : accent
    window.__MYCHU__ = {
      embedded: true,
      bridgeMode: 'none',
      theme: mode,
      apiKey: 'replay-only',
      ...(query.get('interactiveReplies') === 'off' ? {} : { interactiveRepliesEnabled: true }),
      bridgeProtocol: 1,
      themeCss:
        'body,body[data-ds-dark-theme]{--dsw-alias-bg-base:' +
        background +
        ';--dsw-alias-bg-layer-2:' +
        surface +
        ';--dsw-alias-label-primary:' +
        ink +
        ';--dsw-alias-label-secondary:' +
        muted +
        ';--dsw-alias-border-l2:' +
        line +
        ';--dsw-alias-brand-primary : ' +
        replayAccent +
        '}html{font-size:' +
        (query.get('text') === 'large' ? '24px' : '16px') +
        '}',
    }
    if (query.get('hostSave') === '1') {
      let onMessage
      window.MyCHUBridge = {
        addEventListener(_, listener) {
          onMessage = listener
        },
        postMessage(raw) {
          const { id, method, params } = JSON.parse(raw)
          if (method === 'files.save') {
            const bytes = Uint8Array.from(atob(params.base64), (char) => char.charCodeAt(0))
            const html = new TextDecoder().decode(bytes)
            const output = document.createElement('a')
            output.id = 'replay-host-file'
            output.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
            output.textContent = params.name
            output.target = '_blank'
            output.rel = 'noopener'
            document.getElementById(output.id)?.remove()
            document.body.append(output)
          }
          queueMicrotask(() =>
            onMessage?.({ data: JSON.stringify({ id, ok: true, result: true }) })
          )
        },
      }
    }
    function replay(frames, signal, slow = false, interval = 90) {
      const encoder = new TextEncoder()
      let timer
      let next = 0
      const stream = new ReadableStream({
        start(controller) {
          const abort = () => {
            clearTimeout(timer)
            controller.error(new DOMException('Stopped', 'AbortError'))
          }
          signal?.addEventListener('abort', abort, { once: true })
          function emit() {
            const frame = frames[next++]
            if (frame) {
              controller.enqueue(
                encoder.encode('event: ' + frame.type + '\ndata: ' + JSON.stringify(frame) + '\n\n')
              )
              timer = setTimeout(
                emit,
                frame.type === 'content_block_delta' && slow ? 850 : interval
              )
            } else {
              signal?.removeEventListener('abort', abort)
              controller.close()
            }
          }
          emit()
        },
        cancel() {
          clearTimeout(timer)
        },
      })
      return Promise.resolve(
        new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } })
      )
    }

    function playTools(payload, index, signal) {
      const resumes = query.get('case') === 'tools-resume'
      const phases = resumes
        ? [
            toolPhases[0],
            { text: '比较完耗时后，还要权衡预算。', stop: 'max_tokens' },
            { text: '优先选预算内最快的方案。' },
          ]
        : toolPhases
      const phase = phases[index]
      const partial = resumes && index === 2
      const receipt = payload.messages.at(partial ? -2 : -1)
      const lastAnswer = payload.messages.at(partial ? -3 : -2)
      const priorIndex = index - (partial ? 2 : 1)
      const previous = phases[priorIndex]
      const priorId = 'test-tool-' + priorIndex
      const offered = payload.tools.filter((tool) => !tool.type)
      const callId = 'test-tool-' + index
      const usage = {
        input_tokens: 120,
        output_tokens: 30,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      }
      if (
        !phase ||
        (phase.name && !offered.some((tool) => tool.name === phase.name && tool.input_schema)) ||
        (index === phases.length - 1 && offered.length > 0) ||
        (partial &&
          (payload.messages.at(-1).role !== 'assistant' ||
            payload.messages.at(-1).content.at(-1).text !== phases[1].text)) ||
        (previous?.name &&
          (receipt.role !== 'user' ||
            lastAnswer.role !== 'assistant' ||
            !lastAnswer.content.some(
              (block) => block.type === 'tool_use' && block.id === priorId
            ) ||
            !Array.isArray(receipt.content) ||
            receipt.content[0]?.type !== 'tool_result' ||
            receipt.content[0].tool_use_id !== priorId ||
            (!resumes &&
              index === 2 &&
              !receipt.content[0].content.includes('calculations.0.right'))))
      ) {
        return Promise.resolve(new Response('Invalid tool continuation', { status: 422 }))
      }
      const frames = [
        { type: 'message_start', message: { id: 'mock-' + index, content: [], usage } },
      ]
      let blockIndex = 0
      if (phase.text) {
        frames.push(
          {
            type: 'content_block_start',
            index: blockIndex,
            content_block: { type: 'text', text: '' },
          },
          {
            type: 'content_block_delta',
            index: blockIndex,
            delta: { type: 'text_delta', text: phase.text },
          },
          { type: 'content_block_stop', index: blockIndex++ }
        )
      }
      if (phase.name) {
        const json = JSON.stringify(phase.input)
        frames.push(
          {
            type: 'content_block_start',
            index: blockIndex,
            content_block: { type: 'tool_use', name: phase.name, id: callId, input: {} },
          },
          ...[json.slice(0, 33), json.slice(33)].map((part) => ({
            type: 'content_block_delta',
            index: blockIndex,
            delta: { type: 'input_json_delta', partial_json: part },
          })),
          { type: 'content_block_stop', index: blockIndex }
        )
      }
      frames.push(
        {
          type: 'message_delta',
          delta: {
            stop_reason: phase.stop ?? (phase.name ? 'tool_use' : 'end_turn'),
            title: '多阶段回放',
          },
          usage,
        },
        { type: 'message_stop' }
      )
      return replay(frames, signal, false, index > 0 ? 220 : 60)
    }

    const originalFetch = window.fetch
    window.fetch = (url, options) => {
      if (!String(url).endsWith('/anthropic/v1/messages')) return originalFetch(url, options)
      const payload = JSON.parse(options.body)
      document.documentElement.dataset.replayRequests = String(
        Number(document.documentElement.dataset.replayRequests ?? 0) + 1
      )
      if (
        query.get('interactiveReplies') === 'off' &&
        (payload.system.includes('mychu-ui-v1') ||
          payload.tool_choice ||
          payload.tools.some((tool) => !tool.type))
      ) {
        return Promise.resolve(new Response('Unexpected presentation protocol', { status: 422 }))
      }
      if (['tools', 'tools-resume'].includes(query.get('case'))) {
        return playTools(
          payload,
          Number(document.documentElement.dataset.replayRequests) - 1,
          options.signal
        )
      }
      const user = payload.messages.filter((message) => message.role === 'user').at(-1)
      const question = JSON.stringify(user?.content ?? '')
      const route =
        Object.keys(fixtures).find((key) => question.toLowerCase().includes(key)) ?? 'plain'
      const prefix = payload.messages.at(-1)
      const continuation = prefix?.role === 'assistant'
      const prefixText = continuation
        ? prefix.content
            .filter((block) => block.type === 'text')
            .map((block) => block.text)
            .join('')
        : ''
      const chunks =
        route === '停止' && continuation
          ? [fixtures['停止'].join('').slice(prefixText.length), ...fixtures.continue]
          : document.documentElement.dataset.replayRequests === '1'
            ? (directCases[query.get('case')] ?? fixtures[route])
            : fixtures[route]
      const frames = [{ type: 'message_start', message: { id: 'mock', content: [] } }]
      let index = 0
      function startTextBlock() {
        frames.push({
          type: 'content_block_start',
          index,
          content_block: { type: 'text', text: '' },
        })
      }
      startTextBlock()
      for (const [chunkIndex, chunk] of chunks.entries()) {
        const middle = Math.min(11, Math.floor(chunk.length / 2))
        for (const text of [chunk.slice(0, middle), chunk.slice(middle)].filter(Boolean)) {
          frames.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text } })
        }
        if (route === '比较' && chunkIndex === 0) {
          frames.push(
            {
              type: 'content_block_delta',
              index,
              delta: {
                type: 'citations_delta',
                citation: {
                  type: 'web_search_result_location',
                  url: 'https://example.com/tuition',
                  title: '测试来源',
                },
              },
            },
            { type: 'content_block_stop', index }
          )
          index++
          startTextBlock()
        }
      }
      frames.push(
        { type: 'content_block_stop', index },
        {
          type: 'message_delta',
          delta: { stop_reason: route === '停止' && !continuation ? 'max_tokens' : 'end_turn' },
        },
        { type: 'message_stop' }
      )
      return replay(frames, options.signal, question.includes('慢速'))
    }

    setTimeout(() => {
      if (query.get('history') !== 'roundtrip') return
      const status = document.createElement('output')
      status.id = 'replay-history-result'
      document.body.append(status)
      window.__MYCHU_BACKUP__
        .exportHistory()
        .then(({ name, base64 }) => window.__MYCHU_BACKUP__.importHistory(name, base64))
        .then(
          (count) => {
            status.textContent = 'ZIP 往返完成 · ' + count
          },
          (error) => {
            status.textContent = 'ZIP 往返失败 · ' + error.message
          }
        )
    }, 500)
  }.toString() +
  ')(' +
  JSON.stringify({
    'intelligent ui': allDemos,
    仪表盘: dashboard,
    冒泡: bubble,
    wan,
    下一界面: scenarios,
    比较: compare,
    分账: split,
    二分: lesson,
    异常: invalid,
    停止: interrupted,
    continue: partialEnd,
    隔离: isolation,
    plain,
  }) +
  ',' +
  JSON.stringify(theme) +
  ',' +
  JSON.stringify(replayCases) +
  ',' +
  JSON.stringify(toolPhases) +
  ')'

const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}
await readFile(resolve(dist, 'index.html'))
const safeSize = (value, min, max, fallback) =>
  Math.min(max, Math.max(min, Number(value) || fallback))
const port = Number(process.argv[2]) || 8093

createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost')
  const contentType = (value) => response.setHeader('Content-Type', value + '; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  if (url.pathname === '/preview') {
    const width = safeSize(url.searchParams.get('width'), 240, 1600, 365)
    const height = safeSize(url.searchParams.get('height'), 420, 1200, 869)
    const query = new URLSearchParams()
    for (const key of ['theme', 'text', 'history', 'case', 'seed', 'hostSave', 'interactiveReplies']) {
      if (url.searchParams.has(key)) query.set(key, url.searchParams.get(key))
    }
    contentType('text/html')
    response.end(
      '<!doctype html><html lang="zh-CN"><title>MyCHU · Intelligent UI 回放</title><body style="margin:0;background:#292731;display:grid;justify-content:center"><iframe title="MyCHU 内嵌预览" style="border:0;width:min(100vw,' +
        width +
        'px);height:min(100dvh,' +
        height +
        'px)" src="/chat?' +
        query.toString() +
        '"></iframe></body></html>'
    )
    return
  }
  if (url.pathname === '/' || url.pathname === '/chat') {
    contentType('text/html')
    const index = await readFile(resolve(dist, 'index.html'), 'utf8')
    response.end(
      index.replace('<script defer ', '<script src="/replay.js"></script><script defer ')
    )
    return
  }
  if (url.pathname === '/portable-replay') {
    const template = await readFile(resolve(dist, 'intelligent-ui-portable-template.html'), 'utf8')
    const data = JSON.stringify({
      title: '独立界面回放',
      summary: '导出的界面使用相同的本地运行时。',
      data: url.searchParams.has('sandbox')
        ? {
            css: '',
            cssComplete: true,
            html: [
              '<button data-action="increment">递增</button><output data-output="counter">0</output>',
            ],
            htmlComplete: true,
            generating: false,
            jsFunctions:
              'function update(s,a){const value=(s.value||0)+(a.name==="increment"?1:0);return {state:{value},patches:[{type:"text",key:"counter",value:String(value)}]}}',
          }
        : meter,
    }).replaceAll('<', '\\u003c')
    contentType('text/html')
    response.end(
      template.replace(
        '<!--MYCHU_SURFACE_DATA-->',
        () => '<script id="mychu-surface-data" type="application/json">' + data + '</script>'
      )
    )
    return
  }
  if (url.pathname === '/replay.js') {
    contentType('text/javascript')
    response.end(browserScript)
    return
  }
  const target = resolve(dist, '.' + url.pathname)
  if (!target.startsWith(dist + sep)) {
    response.writeHead(404).end()
    return
  }
  try {
    response.setHeader('Content-Type', mime[extname(target)] ?? 'application/octet-stream')
    response.end(await readFile(target))
  } catch {
    response.writeHead(404).end()
  }
}).listen(port, '127.0.0.1', () =>
  console.log('Intelligent UI replay: http://127.0.0.1:' + port + '/preview')
)
