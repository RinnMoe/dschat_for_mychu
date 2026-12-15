import { useEffect, useState, useRef } from 'react'
import type { PointerEvent } from 'react'
import styles from './Onboarding.module.css'
import { Renderer } from '@openuidev/react-lang'
import { ThemeProvider } from '@openuidev/intelligent-ui-library'
import { useTheme } from '../../app/theme.js'
import { CALENDAR_TOOL_NAME, SCHEDULE_DAY_TOOL_NAME } from '../../services/agent/tools.js'
import { replyLibrary, OpenUiDarkMode } from '../../services/openui/library.js'
import { ClientToolRow } from '../messages/ReplyArea.js'
import { Markdown } from '../markdown/Markdown.js'
import { openUiThemes } from '../messages/OpenUiRegion.js'
import region from '../messages/OpenUiRegion.module.css'
import user from '../messages/UserMessage.module.css'
import { integral } from './integral.js'

function Reply({ text }: { text: string }) {
  const [content, setContent] = useState('')
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setContent(text)
      return
    }
    const tokens = text.match(/\*\*.*?\*\*|\d{1,2}:\d{2}|\d+|[a-z]+|./giu) ?? []
    let i = 0
    function tick() {
      const token = tokens[i++]
      setContent((previous) => previous + token)
      if (i < tokens.length) {
        timer = window.setTimeout(tick, /[，。！？]/.test(token) ? 155 : 45)
      }
    }
    let timer = window.setTimeout(tick, 180)
    return () => clearTimeout(timer)
  }, [text])
  return (
    <div className={styles.reply} aria-live="polite" aria-busy={content !== text}>
      <Markdown content={content} cacheKey={text} loading={content !== text} disableLink />
    </div>
  )
}

function Tool({
  name,
  input,
  output,
}: {
  name: string
  input: Record<string, unknown>
  output: object | false
}) {
  return (
    <ClientToolRow
      step={{
        type: 'client_tool',
        key: name,
        id: name,
        name,
        input,
        result: output
          ? {
              type: 'tool_result',
              tool_use_id: name,
              content: JSON.stringify(output),
              status: 'ok',
            }
          : undefined,
        status: output ? 'done' : 'wip',
      }}
    />
  )
}

const schedule = {
  date: '2026-12-16',
  courses: [
    { time: '08:30–10:05', name: '高等数学', location: 'WM1101' },
    { time: '10:25–12:00', name: '大学英语', location: 'WM1101' },
  ],
}
const identity = { identity: { school: '长安大学', role: '本科生' } }
const holiday = {
  summary: '2026–2027学年第一学期',
  weeks: Array.from({ length: 6 }, (_, week) => ({
    start: new Date(Date.UTC(2027, 0, 18 + week * 7)).toISOString().slice(0, 10),
    end: new Date(Date.UTC(2027, 0, 24 + week * 7)).toISOString().slice(0, 10),
    event: '寒假',
    holiday: true,
  })),
}

function Tools({ calendar = false }: { calendar?: boolean }) {
  const [phase, setPhase] = useState(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPhase(2)
      return
    }
    const first = setTimeout(() => setPhase(1), 650)
    const second = calendar && setTimeout(() => setPhase(2), 1500)
    return () => {
      clearTimeout(first)
      if (second) {
        clearTimeout(second)
      }
    }
  }, [calendar])
  if (!calendar) {
    return (
      <>
        <Tool
          name={SCHEDULE_DAY_TOOL_NAME}
          input={{ date: schedule.date }}
          output={phase >= 1 && schedule}
        />
        {phase >= 1 && (
          <Reply text="不用换，高数和大学英语都在 **WM1101**。高数 10:05 下课，英语 10:25 开始，中间有 20 分钟休息。" />
        )}
      </>
    )
  }
  return (
    <>
      <Tool name="user_identity" input={{ action: 'read' }} output={phase >= 1 && identity} />
      {phase >= 1 && (
        <Tool name={CALENDAR_TOOL_NAME} input={{}} output={phase >= 2 && holiday} />
      )}
      {phase >= 2 && (
        <Reply text="根据校历，本学期寒假从2027年1月18日开始，到2月28日结束，共 6 周。" />
      )}
    </>
  )
}

const quizProgram =
  'root = Card([Text("在 [0, 1] 上，用右端点的高度画矩形。矩形越分越细，面积和会怎样？"), RadioGroup($answer, [{value:"A",label:"A　从下方接近 ⅓"},{value:"B",label:"B　从上方接近 ⅓"},{value:"C",label:"C　始终等于 ⅓"}], "选择答案", "list")])'
const feedback: Record<string, string> = {
  A: '方向反了。x² 在这段区间递增，右端点最高，所以矩形会多盖住一小块。再试一次？',
  B: '答对了！每个矩形都比曲线下的面积多出一点。分得越细，多出的总面积就越接近 0。',
  C: '⅓ 是极限值。只要矩形数量有限，右端点取高就会多算一点。再选一次吧。',
}
function Lesson({ quiz = false }: { quiz?: boolean }) {
  const mode = useTheme()
  const [state, setState] = useState<Record<string, unknown>>({})
  const graph = quiz
    ? null
    : integral(typeof state.$parts === 'number' ? state.$parts : 6, mode === 'dark')
  const program = !graph
    ? quizProgram
    : 'root = Card([Row([Text("∫₀¹ x² dx = ⅓"), Text("面积和 ' +
      graph.area +
      '")],8,"center","between"),' +
      graph.program +
      ', Slider($parts,2,64,1,"矩形数量","个")])'
  const text = quiz
    ? (feedback[String(state.$answer)] ?? '试着选一个。提示：在每个小区间里，右端点是不是最高点？')
    : '每个矩形都取右端点的高度。往右拖，矩形越分越细，面积之和就越接近曲线下的面积 **⅓**。'
  return (
    <>
      <div className={region.region}>
        <ThemeProvider mode={mode} {...openUiThemes}>
          <OpenUiDarkMode.Provider value={mode === 'dark'}>
            <Renderer
              library={replyLibrary}
              response={program}
              isStreaming={false}
              initialState={quiz ? { $answer: '' } : { $parts: 6 }}
              onStateUpdate={setState}
            />
          </OpenUiDarkMode.Provider>
        </ThemeProvider>
      </div>
      <Reply key={text} text={text} />
    </>
  )
}

const pages = [
  { title: '有问题？问Yui', scene: null },
  { title: '查课表，做规划：一句话完成', question: '明早两节课之间要换教室吗？', scene: <Tools /> },
  { title: '把知识点画出来，边拖边理解', question: '定积分为什么能算面积？', scene: <Lesson /> },
  { title: '交互式对话能力', question: '刚才的定积分，出道题考考我。', scene: <Lesson quiz /> },
  {
    title: '与MyCHU功能深度融合',
    question: '今年什么时候放寒假？',
    scene: <Tools calendar />,
    note: '功能逐步更新上线',
  },
]

export function Onboarding({ onFinish }: { onFinish: () => void }) {
  const [index, setIndex] = useState(0)
  const start = useRef<{ id: number; x: number; y: number } | null>(null)
  const page = pages[index]
  const last = index === pages.length - 1
  const controls = 'input,textarea,button,[role=slider],[role=radiogroup]'
  function move(delta: number) {
    setIndex((i) => Math.max(0, Math.min(pages.length - 1, i + delta)))
  }
  function endSwipe(event: PointerEvent) {
    const origin = start.current
    start.current = null
    if (!origin || origin.id !== event.pointerId) {
      return
    }
    const x = event.clientX - origin.x
    const y = event.clientY - origin.y
    if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.5) {
      move(-Math.sign(x))
    }
  }
  useEffect(() => {
    function navigate(event: KeyboardEvent) {
      if (
        event.target instanceof Element &&
        event.target.closest('input,textarea,[role=slider],[role=radiogroup]')
      ) {
        return
      }
      if (event.key === 'ArrowRight') {
        move(1)
      }
      if (event.key === 'ArrowLeft') {
        move(-1)
      }
    }
    document.addEventListener('keydown', navigate)
    return () => document.removeEventListener('keydown', navigate)
  }, [])
  return (
    <main
      className={styles.frame}
      aria-label="问 Yui 功能介绍"
      onPointerDown={(event) => {
        start.current = (event.target as Element).closest(controls)
          ? null
          : { id: event.pointerId, x: event.clientX, y: event.clientY }
      }}
      onPointerCancel={() => {
        start.current = null
      }}
      onPointerUp={endSwipe}
    >
      {page.scene ? (
        <article key={index} className={styles.page} aria-label={page.title}>
          <div className={styles.chat}>
            <small className={styles.demo}>模拟对话 · 示例数据</small>
            <div className={user.container}>
              <div className={user.bubble}>{page.question}</div>
            </div>
            {page.scene}
          </div>
          <div className={styles.copy}>
            <strong>{page.title}</strong>
            {page.note && <small>{page.note}</small>}
          </div>
        </article>
      ) : (
        <article className={styles.intro}>
          <h1>
            有问题？<span>问Yui</span>
          </h1>
          <p>基于Deepseek开发的校园Agent</p>
        </article>
      )}
      <footer className={styles.footer}>
        <nav aria-label="选择介绍页">
          {pages.map((item, i) => (
            <button
              key={item.title}
              type="button"
              aria-label={`第${i + 1}页，${item.question ?? item.title}`}
              aria-current={i === index}
              onClick={() => setIndex(i)}
            />
          ))}
        </nav>
        <div className={styles.actions}>
          <button type="button" onClick={onFinish}>
            跳过
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={last ? onFinish : () => move(1)}
          >
            {last ? '开始使用' : '下一步'}
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M4 12h16m-7-7 7 7-7 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </footer>
    </main>
  )
}
