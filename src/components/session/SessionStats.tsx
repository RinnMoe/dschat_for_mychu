import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { GlassBackdrop } from '../../app/liquidGlass.js'
import { useTranslate } from '../../i18n/index.js'
import { computeConversationStats, type ConversationStats } from '../../services/chat/stats.js'
import type { Session } from '../../services/chat/types.js'
import { useOpenUiReliability } from '../../services/openui/reliability.js'
import { useSettings, type Locale } from '../../services/settings.js'
import { Modal } from '../base/Modal.js'
import styles from './SessionStats.module.css'

const tabs = [
  { key: 'overview', label: 'sessionStatsTabOverview' },
  { key: 'tokens', label: 'sessionStatsTabTokens' },
  { key: 'context', label: 'sessionStatsTabContext' },
] as const

type StatsTab = (typeof tabs)[number]['key']

const createFormatters = (locale: Locale) => {
  const number = new Intl.NumberFormat(locale)
  const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 })
  const ratio = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 })
  const minutes = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'minute',
    unitDisplay: 'narrow',
  })
  const seconds = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'narrow',
    maximumFractionDigits: 2,
  })

  return {
    number: (value: number) => number.format(Math.round(value)),
    compact: (value: number) => compact.format(value),
    percent: (value: number | null) =>
      value === null
        ? '—'
        : value > 0 && value < 0.01
          ? '<' + ratio.format(0.0001)
          : ratio.format(value / 100),
    duration: (ms: number) => {
      if (ms < 60_000) {
        return seconds.format(ms / 1000)
      }
      const totalSeconds = Math.round(ms / 1000)
      return minutes.format(Math.floor(totalSeconds / 60)) + ' ' + seconds.format(totalSeconds % 60)
    },
  }
}

type PanelProps = { stats: ConversationStats; format: ReturnType<typeof createFormatters> }

const Metric = ({ label, value, unit }: { label: string; value: string; unit?: string }) => (
  <div>
    <dt>{label}</dt>
    <dd className={styles.metricValue}>
      {value}
      {unit ? <span>{unit}</span> : null}
    </dd>
  </div>
)

const Row = ({ label, value }: { label: ReactNode; value: string }) => (
  <div className={styles.row}>
    <dt>{label}</dt>
    <dd>{value}</dd>
  </div>
)

const ContextGauge = ({ stats, format, detailed = false }: PanelProps & { detailed?: boolean }) => {
  const t = useTranslate()
  return (
    <section
      className={styles.contextCard}
      data-detailed={detailed || undefined}
      aria-label={t('sessionStatsContext')}
    >
      <div className={styles.cardHeading}>
        <h3>{t('sessionStatsContext')}</h3>
        <strong>{format.percent(stats.contextPercent)}</strong>
      </div>
      {stats.contextPercent === null ? (
        <p className={styles.note}>{t('sessionStatsNoContext')}</p>
      ) : (
        <>
          <progress
            className={styles.gauge}
            max={100}
            value={stats.contextPercent}
            aria-label={t('sessionStatsContext')}
          />
          {detailed ? null : (
            <span className={styles.gaugeCaption}>
              {t('sessionStatsContextRatio', {
                used: format.number(stats.contextUsedTokens),
                limit: format.number(stats.contextWindow),
              })}
            </span>
          )}
        </>
      )}
    </section>
  )
}

const OpenUiReliability = ({ format }: Pick<PanelProps, 'format'>) => {
  const t = useTranslate()
  const stats = useOpenUiReliability()
  const issues = [
    ['openUiIssueStructure', stats.structure],
    ['openUiIssueIncomplete', stats.incomplete],
    ['openUiIssueReference', stats.reference],
    ['openUiIssueSchema', stats.schema],
    ['openUiIssueTool', stats.tool],
    ['openUiIssueSize', stats.size],
  ] as const
  const errors = issues
    .filter(([, count]) => count > 0)
    .map(([key, count]) => `${t(key)} ${format.number(count)}`)

  return (
    <section className={styles.contextCard} aria-label={t('openUiReliability')}>
      <div className={styles.cardHeading}>
        <h3>{t('openUiReliability')}</h3>
        <span className={styles.gaugeCaption}>{t('openUiReliabilityScope')}</span>
      </div>
      <p className={styles.note}>{t('openUiReliabilityResults', stats)}</p>
      {stats.previews > 0 ? (
        <p className={styles.note}>
          {t('openUiReliabilityPreview', {
            count: stats.previews,
            ms: Math.round(stats.previewMs / stats.previews),
          })}
        </p>
      ) : null}
      {errors.length > 0 ? <p className={styles.note}>{errors.join(' · ')}</p> : null}
    </section>
  )
}

const OverviewPanel = ({ stats, format }: PanelProps) => {
  const t = useTranslate()
  return (
    <>
      <dl className={styles.metrics}>
        <Metric
          label={t('sessionStatsTotalTokens')}
          value={stats.totalTokens > 0 ? format.number(stats.totalTokens) : '—'}
        />
        <Metric
          label={t('sessionStatsTps')}
          value={stats.tps === null ? '—' : format.number(stats.tps)}
          unit={stats.tps === null ? undefined : 'tok/s'}
        />
      </dl>
      <dl className={styles.rows}>
        <Row
          label={t('sessionStatsTtft')}
          value={stats.ttftMs === null ? '—' : format.duration(stats.ttftMs)}
        />
        <Row
          label={t('sessionStatsModelTime')}
          value={stats.modelMs > 0 ? format.duration(stats.modelMs) : '—'}
        />
        {stats.toolMs === null ? null : (
          <Row label={t('sessionStatsToolTime')} value={format.duration(stats.toolMs)} />
        )}
      </dl>
      <ContextGauge stats={stats} format={format} />
      <OpenUiReliability format={format} />
    </>
  )
}

const TokensPanel = ({ stats, format }: PanelProps) => {
  const t = useTranslate()
  if (stats.totalTokens === 0) {
    return <p className={styles.empty}>{t('sessionStatsNoTokens')}</p>
  }
  const segments = [
    {
      label: t('sessionStatsUncachedInput'),
      count: stats.uncachedInputTokens - stats.cacheCreationTokens,
      color: styles.inputSegment,
    },
    {
      label: t('sessionStatsCacheRead'),
      count: stats.cacheReadTokens,
      color: styles.cacheReadSegment,
    },
    {
      label: t('sessionStatsCacheWrite'),
      count: stats.cacheCreationTokens,
      color: styles.cacheWriteSegment,
    },
    { label: t('sessionStatsOutput'), count: stats.outputTokens, color: styles.outputSegment },
  ]
  return (
    <>
      <dl className={styles.metrics}>
        <Metric label={t('sessionStatsTotalTokens')} value={format.number(stats.totalTokens)} />
        <Metric label={t('sessionStatsCacheHit')} value={format.percent(stats.cacheHitPercent)} />
      </dl>
      <div className={styles.distribution} aria-hidden="true">
        {segments.map(({ label, count, color }) =>
          count > 0 ? <span key={label} className={color} style={{ flexGrow: count }} /> : null
        )}
      </div>
      <dl className={styles.rows}>
        {segments.map(({ label, count, color }) => (
          <Row
            key={label}
            label={
              <span className={styles.legendLabel}>
                <span className={color} aria-hidden="true" />
                {label}
              </span>
            }
            value={format.number(count)}
          />
        ))}
      </dl>
    </>
  )
}

const ContextPanel = ({ stats, format }: PanelProps) => {
  const t = useTranslate()
  const remaining = Math.max(0, stats.contextWindow - stats.contextUsedTokens)
  return (
    <>
      <ContextGauge stats={stats} format={format} detailed />
      <dl className={styles.rows}>
        <Row
          label={t('sessionStatsContextLimit')}
          value={format.number(stats.contextWindow) + ' tok'}
        />
        {stats.contextPercent === null ? null : (
          <>
            <Row
              label={t('sessionStatsContextInput')}
              value={format.number(stats.contextUsedTokens) + ' tok'}
            />
            <Row
              label={t('sessionStatsContextRemaining')}
              value={format.number(remaining) + ' tok'}
            />
          </>
        )}
      </dl>
      <p className={styles.note}>{t('sessionStatsContextExplanation')}</p>
    </>
  )
}

const tabPanels = { overview: OverviewPanel, tokens: TokensPanel, context: ContextPanel }

/** 输入框底部的会话统计摘要；点击打开完整统计。 */
export const SessionStats = ({ session }: { session: Session }) => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<StatsTab>('overview')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const tabListRef = useRef<HTMLDivElement>(null)
  const id = useId()
  const stats = useMemo(() => computeConversationStats(session), [session])
  const format = useMemo(() => createFormatters(locale), [locale])
  const rounds = t('sessionStatsRounds', { rounds: stats.rounds, steps: stats.steps })

  const handleTabKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex(({ key }) => key === tab)
    let next = index
    switch (event.key) {
      case 'ArrowRight':
        next = (index + 1) % tabs.length
        break
      case 'ArrowLeft':
        next = (index + tabs.length - 1) % tabs.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = tabs.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    setTab(tabs[next].key)
    tabListRef.current?.querySelectorAll('button')[next]?.focus()
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.summary}
        aria-label={t('sessionStats')}
        aria-haspopup="dialog"
        onClick={() => {
          setTab('overview')
          setOpen(true)
        }}
      >
        <GlassBackdrop compact />
        <span>{rounds}</span>
        {stats.tps === null ? null : <span>{format.number(stats.tps)} tok/s</span>}
        {stats.totalTokens > 0 ? <span>{format.compact(stats.totalTokens)} tok</span> : null}
        {stats.contextPercent === null ? null : <span>{format.percent(stats.contextPercent)}</span>}
      </button>
      {open ? (
        <Modal
          title={
            <>
              <span className={styles.title}>{t('sessionStats')}</span>
              <span className={styles.titleMeta}>{rounds}</span>
            </>
          }
          closable
          className={styles.dialog}
          mainClassName={styles.dialogMain}
          onClose={() => {
            setOpen(false)
            triggerRef.current?.focus({ preventScroll: true })
          }}
        >
          <div
            ref={tabListRef}
            className={styles.tabs}
            role="tablist"
            aria-label={t('sessionStats')}
            onKeyDown={handleTabKeys}
          >
            {tabs.map(({ key, label }) => (
              <button
                key={key}
                id={id + '-tab-' + key}
                type="button"
                role="tab"
                aria-controls={id + '-panel-' + key}
                aria-selected={tab === key}
                tabIndex={tab === key ? 0 : -1}
                autoFocus={key === 'overview'}
                className={styles.tab}
                onClick={() => setTab(key)}
              >
                {t(label)}
              </button>
            ))}
          </div>
          {tabs.map(({ key }) => {
            const Panel = tabPanels[key]
            return (
              <div
                key={key}
                id={id + '-panel-' + key}
                className={styles.panel}
                role="tabpanel"
                aria-labelledby={id + '-tab-' + key}
                tabIndex={0}
                hidden={tab !== key}
              >
                <Panel stats={stats} format={format} />
              </div>
            )
          })}
        </Modal>
      ) : null}
    </>
  )
}
