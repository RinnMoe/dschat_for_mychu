import { useTranslate } from '../../i18n/index.js'
import { callHost } from '../../mychu/bridge.js'
import { hostQuery } from '../../mychu/queries.js'
import { SCHEDULE_DAY_TOOL_NAME, CALENDAR_TOOL_NAME } from '../../services/agent/tools.js'
import clsx from 'clsx'
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  IconBrowseOutline16,
  IconBrowseWarningOutline16,
  IconChevronDownOutline14,
  IconChevronRightOutline14,
  IconCheckedOutline14,
  IconCloseFill14,
  IconLinkOutline16,
  IconRightUpOutline14,
  IconSearchOutline16,
  IconSearchWarningOutline16,
  IconThinkOutline16,
} from '../base/icons.js'
import {
  MdBuild,
  MdCalendarToday,
  MdCalculate,
  MdCheckCircleOutline,
  MdChecklist,
  MdMenuBook,
  MdSearch,
  MdErrorOutline,
  MdForum,
  MdPersonOutline,
  MdRadioButtonChecked,
  MdRadioButtonUnchecked,
  MdRateReview,
  MdSchedule,
  MdWidgets,
} from 'react-icons/md'
import type { AssistantMessage, ThinkingPart } from '../../services/chat/types.js'
import {
  getAreaTitle,
  isDeepSearchKind,
  isImageSearchKind,
  type ClientToolStep,
  type FindStep,
  type OpenStep,
  type PageItem,
  type ReadLinkStep,
  type ReplyView,
  type SearchStep,
  type Source,
  type Step,
} from '../../services/chat/view.js'
import { Tooltip } from '../base/Tooltip.js'
import { Markdown } from '../markdown/Markdown.js'
import { SiteThumbnails } from '../search/SiteLogo.js'
import { toggleSearchPanel, useSearchPanel } from '../search/searchPanelState.js'
import styles from './ReplyArea.module.css'
import './thinking.markdown.css'

/** 进行中时每秒刷新，用于思考用时与搜索词轮播 */
const useTicker = (active: boolean, interval: number) => {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!active) {
      return
    }
    const timer = setInterval(() => setTick((value) => value + 1), interval)
    return () => clearInterval(timer)
  }, [active, interval])
  return tick
}

/**
 * 思考与工具步骤的时间线：
 * 开启深度思考时带可折叠的标题（正在思考 / 正在搜索 / 正在浏览网页 / 已思考（用时 N 秒））；
 * 未开启时只有工具步骤（如普通搜索的「已阅读 N 个网页」）。
 */
export const ReplyArea = memo(function ReplyArea({
  message,
  view,
  streaming,
  hasResponse,
}: {
  message: AssistantMessage
  view: ReplyView
  streaming: boolean
  hasResponse: boolean
}) {
  useTranslate()
  const [open, setOpen] = useState(false)
  const titleActive = streaming && !hasResponse
  useTicker(titleActive, 1000)
  if (view.steps.length === 0 && !(message.thinking && streaming)) {
    return null
  }
  // 未记录请求开关时，按是否有思考内容显示标题。
  const thinking = message.thinking ?? view.steps.some((step) => step.type === 'thinking')
  const title = thinking ? getAreaTitle(message, view, streaming, Date.now(), hasResponse) : null
  const preview =
    title && titleActive && !open
      ? view.steps
          .flatMap((step) =>
            step.type === 'thinking' ? [step.blocks.map((block) => block.thinking).join('')] : []
          )
          .join('\n\n')
          .trim()
      : ''
  const stopped = !streaming && !hasResponse
  return (
    <div className={styles.area}>
      {title ? (
        <button
          type="button"
          className={styles.title}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <span className={styles.titleRow}>
            <span className={clsx(styles.titleIcon, stopped && styles.stoppedIcon)}>
              <IconThinkOutline16 />
            </span>
            <span className={clsx(styles.titleText, titleActive && styles.shimmer)}>{title}</span>
            {open ? <IconChevronDownOutline14 /> : <IconChevronRightOutline14 />}
          </span>
          {preview ? <ThinkingPreview text={preview} /> : null}
        </button>
      ) : null}
      {open || !title ? (
        <div className={styles.steps}>
          {view.steps.map((step, index) => (
            <StepItem
              key={stepKey(step, index)}
              step={step}
              message={message}
              sources={view.sources}
              streaming={streaming}
              isLast={index === view.steps.length - 1}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
})

const ThinkingPreview = ({ text }: { text: string }) => {
  const viewportRef = useRef<HTMLSpanElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const viewport = viewportRef.current
    const content = textRef.current
    if (!viewport || !content) {
      return
    }
    const updateFade = () => {
      viewport.classList.toggle(styles.previewClipped, content.offsetHeight > viewport.clientHeight)
    }
    const observer = new ResizeObserver(updateFade)
    observer.observe(viewport)
    observer.observe(content)
    updateFade()
    return () => observer.disconnect()
  }, [])
  return (
    <span className={styles.preview} aria-hidden="true">
      <span className={styles.previewViewport} ref={viewportRef}>
        <span className={styles.previewText} ref={textRef}>
          {text}
        </span>
      </span>
    </span>
  )
}

const stepKey = (step: Step, index: number) =>
  step.type === 'thinking' || step.type === 'text' || step.type === 'search'
    ? step.key
    : `${step.type}-${index}`

const StepItem = ({
  step,
  message,
  sources,
  streaming,
  isLast,
}: {
  step: Step
  message: AssistantMessage
  sources: Source[]
  streaming: boolean
  isLast: boolean
}) => {
  switch (step.type) {
    case 'thinking': {
      const lastBlock = step.blocks.at(-1)
      const thinking =
        streaming && lastBlock?.startedAt !== undefined && lastBlock.endedAt === undefined
      return (
        <ContentItem isLast={isLast} active={thinking}>
          <Markdown
            content={step.blocks.map((block) => block.thinking).join('')}
            loading={thinking}
            cacheKey={`${message.id}-${step.key}`}
            disableLink
          />
        </ContentItem>
      )
    }
    case 'text':
      return (
        <ContentItem isLast={isLast} active={false}>
          <Markdown
            content={step.markdown}
            loading={streaming && isLast}
            cacheKey={`${message.id}-${step.key}`}
            disableLink={false}
            sources={sources}
          />
        </ContentItem>
      )
    case 'search':
      return <SearchRow step={step} message={message} streaming={streaming} isLast={isLast} />
    case 'open':
      return <OpenRow step={step} sources={sources} isLast={isLast} />
    case 'find':
      return <FindRow step={step} isLast={isLast} />
    case 'read_link':
      return <ReadLinkRow step={step} isLast={isLast} />
    default:
      return null
  }
}

/** 思考或过程性文字：左侧圆点 + 竖线，小号 markdown */
const ContentItem = ({
  children,
  active,
  isLast,
}: {
  children: ReactNode
  active: boolean
  isLast: boolean
}) => (
  <div className={clsx(styles.content, 'ds-think-content', isLast && styles.lastItem)}>
    <span className={styles.dot}>
      <span className={clsx(styles.dotInner, !active && styles.inactive)} />
    </span>
    {children}
  </div>
)

/** 搜索：普通搜索为「已阅读 N 个网页」，边想边搜为「搜索到 N 个网页」，点击打开搜索结果 */
const SearchRow = ({
  step,
  message,
  streaming,
  isLast,
}: {
  step: SearchStep
  message: AssistantMessage
  streaming: boolean
  isLast: boolean
}) => {
  const t = useTranslate()
  const entry = useSearchPanel((state) => state.entry)
  const wip = step.status === 'wip'
  const tick = useTicker(wip && step.queries.length > 1, 2000)
  const count = step.results.length
  const clickable = !wip && count > 0
  const panelEntry = `${message.id}-search-${step.key}`
  const failed = step.status === 'failed'
  const interrupted = failed && !streaming && message.status === 'stopped'

  let body: ReactNode
  if (wip) {
    body =
      step.queries.length > 0 ? (
        <span className={styles.searchWip} key={tick}>
          <span className={styles.shimmer}>
            {`${t('toolSearchIntro')} ${step.queries[tick % step.queries.length]}`}
          </span>
        </span>
      ) : (
        <span className={styles.shimmer}>
          {t(isImageSearchKind(step.kind) ? 'imageSearching' : 'messageSearching')}
        </span>
      )
  } else if (interrupted) {
    body = <span>{t('searchStopped')}</span>
  } else if (failed) {
    body = <span>{t('toolSearchFail')}</span>
  } else if (count === 0) {
    body = (
      <span>{t(isDeepSearchKind(step.kind) ? 'toolSearchNoResult' : 'messageSearchNoResult')}</span>
    )
  } else {
    const text = t(
      isDeepSearchKind(step.kind)
        ? count === 1
          ? 'toolSearch1Result'
          : 'toolSearchResults'
        : count === 1
          ? 'messageSearchResult'
          : 'messageSearchResults',
      { count }
    )
    body = (
      <>
        <span className={styles.summary}>{text}</span>
        <SiteThumbnails sources={step.results} />
      </>
    )
  }
  return (
    <div
      className={clsx(
        styles.row,
        !isLast && styles.withLine,
        clickable && styles.clickable,
        entry === panelEntry && styles.active
      )}
      onClick={clickable ? () => toggleSearchPanel(panelEntry, step.results) : undefined}
    >
      <span className={styles.rowIcon}>
        {failed ? <IconSearchWarningOutline16 /> : <IconSearchOutline16 />}
      </span>
      {body}
    </div>
  )
}

/** 工具行外壳：左侧图标，右侧可换行的内容 */
const ToolRow = ({
  icon,
  children,
  isLast,
}: {
  icon: ReactNode
  children: ReactNode
  isLast: boolean
}) => (
  <div className={clsx(styles.tool, !isLast && styles.withLine)}>
    <span className={clsx(styles.rowIcon, styles.toolIcon)}>{icon}</span>
    <div className={styles.toolBody}>{children}</div>
  </div>
)

const PageLink = ({ page, failedTip }: { page: PageItem; failedTip?: string }) => (
  <span
    className={clsx(
      styles.page,
      page.status === 'failed' || !page.url ? styles.pageFailed : styles.pageDone
    )}
  >
    {page.status === 'failed' ? (
      <Tooltip content={failedTip}>
        <span className={styles.pageText}>{page.title}</span>
      </Tooltip>
    ) : (
      <a className={styles.pageText} href={page.url} target="_blank" rel="noreferrer">
        {page.title}
      </a>
    )}
    <span className={styles.pageIcon}>
      <IconRightUpOutline14 />
    </span>
  </span>
)

/** 边想边搜打开的网页：「浏览 N 个页面」+ 最多 5 个页面 */
const OpenRow = ({
  step,
  sources,
  isLast,
}: {
  step: OpenStep
  sources: Source[]
  isLast: boolean
}) => {
  const t = useTranslate()
  const wip = step.pages.some((page) => page.status === 'wip')
  const allFailed = step.pages.every((page) => page.status === 'failed')
  const count = step.pages.length
  const intro = t(count === 1 ? 'toolOpenOneIntro' : 'toolOpensIntro', { count })
  const panelEntry = `open-${step.pages[0]?.id}`
  return (
    <ToolRow
      icon={allFailed ? <IconBrowseWarningOutline16 /> : <IconBrowseOutline16 />}
      isLast={isLast}
    >
      {allFailed ? (
        t('toolOpenFail')
      ) : (
        <>
          <span className={clsx(styles.intro, wip && styles.shimmer)}>{intro}</span>
          {step.pages.slice(0, 5).map((page) => (
            <PageLink key={page.id} page={page} failedTip={t('toolOpenFailTooltip')} />
          ))}
          {count > 5 ? (
            <span
              className={styles.chip}
              onClick={() =>
                toggleSearchPanel(
                  panelEntry,
                  sources.filter((source) => step.pages.some((page) => page.url === source.url))
                )
              }
            >
              {t('toolOpenViewAll')}
            </span>
          ) : null}
        </>
      )}
    </ToolRow>
  )
}

/** 边想边搜的页内查找：「查找关键词」+ 关键词标签 */
const FindRow = ({ step, isLast }: { step: FindStep; isLast: boolean }) => {
  const t = useTranslate()
  const wip = step.patterns.some((item) => item.status === 'wip')
  const allFailed = step.patterns.every((item) => item.status === 'failed')
  return (
    <ToolRow
      icon={allFailed ? <IconBrowseWarningOutline16 /> : <IconBrowseOutline16 />}
      isLast={isLast}
    >
      {allFailed ? (
        t('toolFindFail')
      ) : (
        <>
          <span className={clsx(styles.intro, wip && styles.shimmer)}>{t('toolFindIntro')}</span>
          {step.patterns.map((item) => (
            <Tooltip
              key={item.id}
              content={item.status === 'failed' ? t('toolFindFailTooltip') : null}
            >
              <span className={clsx(styles.chip, item.status === 'failed' && styles.chipFailed)}>
                {item.status === 'wip' ? null : (
                  <span className={styles.chipIcon}>
                    {item.status === 'failed' ? <IconCloseFill14 /> : <IconCheckedOutline14 />}
                  </span>
                )}
                <span className={styles.chipText}>{item.pattern}</span>
              </span>
            </Tooltip>
          ))}
        </>
      )}
    </ToolRow>
  )
}

const getStepThinkingMs = (blocks: ThinkingPart[], now: number): number | null => {
  let total = 0
  for (const block of blocks) {
    if (block.elapsedSeconds !== undefined) {
      total += block.elapsedSeconds * 1000
      continue
    }
    if (block.startedAt === undefined) {
      return null
    }
    total += (block.endedAt ?? now) - block.startedAt
  }
  return total
}

/** 单步思考折叠条：进行中实时轮播计时与尾部预览；完成后默认折叠，点击展开该步思考正文。 */
export const ThinkingStepBar = memo(function ThinkingStepBar({
  messageId,
  stepKey: keyId,
  blocks,
  streaming,
  active,
}: {
  messageId: string
  stepKey: string
  blocks: ThinkingPart[]
  streaming: boolean
  active: boolean
}) {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const tickerActive = streaming && active
  useTicker(tickerActive, 1000)

  const markdown = blocks.map((block) => block.thinking).join('')
  const elapsedMs = getStepThinkingMs(blocks, Date.now())
  let label: string
  if (tickerActive) {
    const seconds = Math.max(0, Math.floor((elapsedMs ?? 0) / 1000))
    label = t('messageThinking', { count: seconds })
  } else if (
    !streaming &&
    blocks.some((block) => block.startedAt !== undefined && block.endedAt === undefined)
  ) {
    label = t('messageThinkStopped')
  } else if (elapsedMs === null) {
    label = t('thinkingSwitch')
  } else {
    const seconds = Math.max(1, Math.round(elapsedMs / 1000))
    label = t(seconds === 1 ? 'messageThinkDuration' : 'messageThinkDurationPlural', {
      count: seconds,
    })
  }

  const preview = tickerActive && !open ? markdown.trim() : ''
  const stopped = !streaming && !active && blocks.some((b) => b.endedAt === undefined)

  return (
    <div className={styles.stepSegment}>
      <button
        type="button"
        className={styles.title}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.titleRow}>
          <span className={clsx(styles.titleIcon, stopped && styles.stoppedIcon)}>
            <IconThinkOutline16 />
          </span>
          <span className={clsx(styles.titleText, tickerActive && styles.shimmer)}>{label}</span>
          {open ? <IconChevronDownOutline14 /> : <IconChevronRightOutline14 />}
        </span>
        {preview ? <ThinkingPreview text={preview} /> : null}
      </button>
      {open && markdown.trim() ? (
        <div className={styles.steps}>
          <ContentItem isLast active={tickerActive}>
            <Markdown
              content={markdown}
              loading={tickerActive}
              cacheKey={`${messageId}-${keyId}`}
              disableLink
            />
          </ContentItem>
        </div>
      ) : null}
    </div>
  )
})

const parseToolOutput = (content: string | undefined): Record<string, unknown> | null => {
  if (!content) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(content)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

type PlanStepEntry = { title: string; status: 'pending' | 'in_progress' | 'done' }

const readPlanSteps = (
  input: Record<string, unknown>,
  output: Record<string, unknown> | null
): { summary?: string; steps: PlanStepEntry[] } => {
  const source = output ?? input
  const rawSteps = Array.isArray(source.steps) ? source.steps : []
  const steps = rawSteps.flatMap((item): PlanStepEntry[] => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      return []
    }
    const record = item as Record<string, unknown>
    const title = typeof record.title === 'string' ? record.title.trim() : ''
    if (!title) {
      return []
    }
    const status =
      record.status === 'in_progress' || record.status === 'done' ? record.status : 'pending'
    return [{ title, status }]
  })
  const summary = typeof source.summary === 'string' ? source.summary.trim() : undefined
  return { summary, steps }
}

function ScheduleDayCard({ step }: { step: ClientToolStep }) {
  const t = useTranslate()
  const [openFailed, setOpenFailed] = useState(false)
  const output = parseToolOutput(step.result?.content)
  const courses = Array.isArray(output?.courses) ? output.courses : null
  const date = typeof output?.date === 'string' ? output.date : ''
  const loading = step.status === 'wip'
  const message = () => {
    if (loading) { return t('scheduleLoading') }
    if (output?.denied) { return t('academicDenied') }
    if (output?.cancelled) { return t('scheduleCancelled') }
    switch (output?.error) {
      case 'invalid_date': return t('scheduleInvalidDate')
      case 'one_day_per_turn': return t('scheduleOneDay')
      case 'login_required': return t('scheduleLogin')
    }
    if (!courses || !date) { return t('scheduleUnavailable') }
    return courses.length === 0 ? t('scheduleEmpty') : null
  }
  const openSchedule = async () => {
    const opened = await callHost<boolean>('host.openSchedule').catch(() => false)
    setOpenFailed(!opened)
  }
  return (
    <section className={styles.toolCard} aria-label={t('scheduleDay')}>
      <div className={styles.toolCardHeader}>
        <span className={styles.toolCardIcon}><MdCalendarToday size={16} /></span>
        <strong className={styles.toolCardTitle}>{t('scheduleDay')}</strong>
        <span>{date}</span>
      </div>
      <div role="status" className={loading ? styles.shimmer : undefined}>{message()}</div>
      {courses?.map((course, i) => (
        <div key={i} className={styles.scheduleCourse}>
          <span>{String(course?.time ?? '')}</span>
          <div>
            <strong>{String(course?.name ?? '')}</strong>
            {course?.location ? <div>{String(course.location)}</div> : null}
          </div>
        </div>
      ))}
      {output?.source === 'roomisCache' ? <div>{t('scheduleCached')}</div> : null}
      {output?.source === 'academic' ? <div>{t('scheduleAcademic')}</div> : null}
      {!loading && !output?.cancelled && hostQuery(SCHEDULE_DAY_TOOL_NAME) ? (
        <button className={styles.scheduleOpen} type="button" onClick={openSchedule}>
          {t('scheduleOpen')} →
        </button>
      ) : null}
      {openFailed ? <div role="alert">{t('scheduleOpenFailed')}</div> : null}
    </section>
  )
}

/** 交错时间线中的本地客户端工具卡片（时间/计算/规划/校验等）。 */
export const ClientToolRow = memo(function ClientToolRow({ step }: { step: ClientToolStep }) {
  const t = useTranslate()
  const [expanded, setExpanded] = useState(false)
  const output = parseToolOutput(step.result?.content)
  const wip = step.status === 'wip'
  const failed = step.status === 'failed'

  if (step.name === SCHEDULE_DAY_TOOL_NAME) {
    return <ScheduleDayCard step={step} />
  }
  if (step.name === 'plan_steps') {
    const plan = readPlanSteps(step.input, output)
    return (
      <div className={clsx(styles.toolCard, failed && styles.toolCardFailed)}>
        <div className={styles.toolCardHeader}>
          <span className={styles.toolCardIcon}>
            <MdChecklist size={15} />
          </span>
          <span className={styles.toolCardTitle}>
            {plan.summary || t('toolPlanLabel')}
          </span>
          <span className={clsx(styles.toolCardMeta, wip && styles.shimmer)}>
            {wip ? t('toolStatusRunning') : `${plan.steps.length}`}
          </span>
        </div>
        {plan.steps.length > 0 ? (
          <ul className={styles.planList}>
            {plan.steps.map((item, idx) => (
              <li key={`${idx}-${item.title}`} className={styles.planItem}>
                <span className={styles.planIcon}>
                  {item.status === 'done' ? (
                    <MdCheckCircleOutline size={14} />
                  ) : item.status === 'in_progress' ? (
                    <MdRadioButtonChecked size={14} />
                  ) : (
                    <MdRadioButtonUnchecked size={14} />
                  )}
                </span>
                <span className={styles.planTitle}>{item.title}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    )
  }

  let icon: ReactNode = <MdBuild size={15} />
  let title = t('toolGenericLabel', { name: step.name })
  let valueText = ''

  // The offline onboarding scene has no native bridge.
  const query = hostQuery(step.name) ?? (step.name === CALENDAR_TOOL_NAME
    ? { icon: 'calendar', title: t('academicCalendar') }
    : undefined)
  if (query) {
    const Icon = query.icon === 'calendar' ? MdCalendarToday
      : query.icon === 'book' ? MdMenuBook
      : query.icon === 'checklist' ? MdChecklist : MdSearch
    icon = <Icon size={15} />
    title = query.title
    if (wip) {
      valueText = t('toolStatusRunning')
    } else if (output?.denied) {
      valueText = t('academicDenied')
    } else if (output?.cancelled) {
      valueText = t('scheduleCancelled')
    } else if (output?.error === 'login_required') {
      valueText = t('scheduleLogin')
    } else if (failed || output?.error) {
      valueText = t('toolStatusFailed')
    } else if (typeof output?.summary === 'string') {
      valueText = output.summary
    } else {
      valueText = t('toolStatusDone')
    }
  } else if (step.name === 'calculate') {
    icon = <MdCalculate size={15} />
    title = t('toolCalculateLabel')
    const expr = typeof step.input.expression === 'string' ? step.input.expression.trim() : ''
    if (wip) {
      valueText = expr
    } else if (failed) {
      valueText = typeof output?.error === 'string' ? output.error : t('toolStatusFailed')
    } else if (output?.formatted !== undefined) {
      valueText = expr ? `${expr} = ${String(output.formatted)}` : String(output.formatted)
    }
  } else if (step.name === 'get_current_time') {
    icon = <MdSchedule size={15} />
    title = t('toolTimeLabel')
    if (wip) {
      valueText = t('toolStatusRunning')
    } else if (failed) {
      valueText = typeof output?.error === 'string' ? output.error : t('toolStatusFailed')
    } else if (output) {
      const base = [output.localDate, output.weekday, output.localTime].filter(Boolean).join(' ')
      const extra =
        output.daysUntilTarget !== undefined
          ? ` (${String(output.targetDate ?? '')}: ${String(output.daysUntilTarget)}d)`
          : output.offsetDate !== undefined
            ? ` -> ${String(output.offsetDate)}`
            : ''
      valueText = `${base}${extra}`.trim()
    }
  } else if (step.name === 'validate_openui') {
    icon = <MdWidgets size={15} />
    title = t('toolValidateUiLabel')
    if (wip) {
      valueText = t('toolStatusRunning')
    } else if (failed) {
      valueText = typeof output?.error === 'string' ? output.error : t('toolStatusFailed')
    } else if (output) {
      valueText = output.valid === true ? t('toolStatusDone') : String(output.issue ?? t('toolStatusFailed'))
    }
  } else if (step.name === 'user_identity') {
    icon = <MdPersonOutline size={15} />
    const action = step.input.action === 'update' ? 'update' : 'read'
    title = t(action === 'update' ? 'toolUserIdentityUpdateLabel' : 'toolUserIdentityLabel')
    if (wip) {
      valueText = t('toolStatusRunning')
    } else if (failed) {
      valueText =
        output?.disabled === true
          ? t('toolUserIdentityDisabled')
          : typeof output?.error === 'string'
            ? output.error
            : t('toolStatusFailed')
    } else if (output) {
      const identity =
        output.identity !== null && typeof output.identity === 'object' && !Array.isArray(output.identity)
          ? (output.identity as Record<string, unknown>)
          : null
      const summary = [identity?.school, identity?.role, identity?.campus]
        .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
        .join(' · ')
      valueText = summary || t('toolStatusDone')
    }
  } else if (step.name === 'mychu_feedback_list') {
    icon = <MdForum size={15} />
    title = t('toolFeedbackListLabel')
    if (wip) {
      valueText = t('toolStatusRunning')
    } else if (failed) {
      valueText =
        typeof output?.message === 'string'
          ? output.message
          : typeof output?.error === 'string'
            ? output.error
            : t('toolStatusFailed')
    } else if (output) {
      const count = typeof output.count === 'number' ? output.count : undefined
      valueText = count !== undefined ? t('toolFeedbackCount', { count }) : t('toolStatusDone')
    }
  } else if (step.name === 'mychu_feedback_submit') {
    icon = <MdRateReview size={15} />
    title = t('toolFeedbackSubmitLabel')
    if (wip) {
      valueText = t('toolFeedbackWaitingConfirm')
    } else if (failed) {
      valueText =
        typeof output?.message === 'string'
          ? output.message
          : typeof output?.error === 'string'
            ? output.error
            : t('toolStatusFailed')
    } else if (output?.submitted === true) {
      valueText = t('toolFeedbackSubmitted')
    } else if (output?.cancelled === true) {
      valueText = t('toolFeedbackCancelled')
    } else {
      valueText = t('toolStatusDone')
    }
  } else if (wip) {
    valueText = t('toolStatusRunning')
  } else if (failed) {
    valueText = t('toolStatusFailed')
  } else {
    valueText = t('toolStatusDone')
  }

  const hasDetail = Object.keys(step.input).length > 0 || output !== null
  return (
    <div className={clsx(styles.toolCard, failed && styles.toolCardFailed)}>
      <button
        type="button"
        className={styles.toolCardToggle}
        aria-expanded={hasDetail ? expanded : undefined}
        disabled={!hasDetail}
        onClick={() => hasDetail && setExpanded((prev) => !prev)}
      >
        <span className={styles.toolCardIcon}>
          {failed ? <MdErrorOutline size={15} /> : icon}
        </span>
        <span className={styles.toolCardTitle}>{title}</span>
        {valueText ? (
          <span className={styles.toolCardValue}>
            <span className={wip ? styles.shimmer : undefined}>{valueText}</span>
          </span>
        ) : null}
        {hasDetail ? (
          <span className={styles.toolCardChevron}>
            {expanded ? <IconChevronDownOutline14 /> : <IconChevronRightOutline14 />}
          </span>
        ) : null}
      </button>
      {expanded && hasDetail ? (
        <pre className={styles.toolCardDetail}>
          {JSON.stringify({ input: step.input, ...(output ? { output } : {}) }, null, 2)}
        </pre>
      ) : null}
    </div>
  )
})

/** 交错时间线中的服务端工具（搜索 / 浏览页面 / 页内查找 / 阅读链接）。 */
export const ServerToolSegment = memo(function ServerToolSegment({
  step,
  message,
  sources,
  streaming,
}: {
  step: SearchStep | OpenStep | FindStep | ReadLinkStep
  message: AssistantMessage
  sources: Source[]
  streaming: boolean
}) {
  return (
    <div className={styles.serverToolSegment}>
      <StepItem step={step} message={message} sources={sources} streaming={streaming} isLast />
    </div>
  )
})

/** 阅读用户消息中的链接：视图只保留仍在读取的链接。 */
const ReadLinkRow = ({ step, isLast }: { step: ReadLinkStep; isLast: boolean }) => {
  const t = useTranslate()
  return (
    <ToolRow icon={<IconLinkOutline16 />} isLast={isLast}>
      <span className={clsx(styles.intro, styles.shimmer)}>{t('readingLink')}</span>
      {step.links.map((link) => (
        <PageLink key={link.id} page={link} />
      ))}
    </ToolRow>
  )
}

/** 独立的 OpenUI 构思/生成提示条：只显示指定状态文案，不展示任何思考原文、预览或展开开关。 */
export const OpenUiThinkingBar = memo(function OpenUiThinkingBar({
  label,
}: {
  label?: string
} = {}) {
  const t = useTranslate()
  return (
    <div className={styles.openUiThinkingBar}>
      <span className={styles.titleRow}>
        <span className={styles.titleIcon}>
          <MdWidgets size={16} />
        </span>
        <span className={clsx(styles.titleText, styles.shimmer)}>
          {label ?? t('openUiDesigning')}
        </span>
      </span>
    </div>
  )
})

/** OpenUI 组件生成失败时的紧凑提示条 */
export const OpenUiErrorNotice = memo(function OpenUiErrorNotice() {
  const t = useTranslate()
  return (
    <div className={clsx(styles.toolCard, styles.toolCardFailed)}>
      <div className={styles.toolCardHeader}>
        <span className={styles.toolCardIcon}>
          <MdErrorOutline size={15} />
        </span>
        <span className={styles.toolCardTitle}>{t('openUiDesignFailed')}</span>
      </div>
    </div>
  )
})
