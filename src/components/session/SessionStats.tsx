import { useMemo, useState } from 'react'
import { MdStorage } from 'react-icons/md'
import { useTranslate } from '../../i18n/index.js'
import { computeConversationStats, type ConversationStats } from '../../services/chat/stats.js'
import type { Session } from '../../services/chat/types.js'
import { Modal } from '../base/Modal.js'
import styles from './SessionStats.module.css'

type StatsTab = 'overview' | 'tokens' | 'context'

const number = new Intl.NumberFormat('en-US')

const compact = (value: number): string => {
  if (value >= 1_000_000) { return `${(value / 1_000_000).toFixed(1)}M` }
  if (value >= 1_000) { return `${(value / 1_000).toFixed(1)}k` }
  return `${Math.round(value)}`
}

const duration = (ms: number): string => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes > 0 ? `${minutes}分${seconds % 60}秒` : `${seconds}秒`
}

const percent = (value: number | null): string =>
  value === null ? '—' : `${Math.round(value)}%`

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className={styles.row}>
    <span>{label}</span>
    <span>{value}</span>
  </div>
)

const OverviewRows = ({ stats }: { stats: ConversationStats }) => {
  const t = useTranslate()
  return (
    <div className={styles.rows}>
      <Row label={t('sessionStatsModelTime')} value={stats.modelMs > 0 ? duration(stats.modelMs) : '—'} />
      <Row label={t('sessionStatsToolTime')} value={stats.toolMs === null ? '—' : duration(stats.toolMs)} />
      <Row
        label={t('sessionStatsTtft')}
        value={stats.ttftMs === null ? '—' : `${(stats.ttftMs / 1000).toFixed(1)}秒`}
      />
      <Row label={t('sessionStatsTps')} value={stats.tps === null ? '—' : `${stats.tps.toFixed(0)} tok/s`} />
      <Row label={t('sessionStatsTokens')} value={compact(stats.totalTokens)} />
      <Row label={t('sessionStatsCacheHit')} value={percent(stats.cacheHitPercent)} />
      <Row label={t('sessionStatsContext')} value={percent(stats.contextPercent)} />
    </div>
  )
}

const TokenRows = ({ stats }: { stats: ConversationStats }) => {
  const t = useTranslate()
  return (
    <>
      <div className={styles.sectionHeader}>
        <span className={styles.sectionTitle}>
          <MdStorage size={16} />
          {t('sessionStatsTokenUsage')}
        </span>
        <span>{number.format(stats.totalTokens)} tok</span>
      </div>
      <div className={styles.rows}>
        <Row label={t('sessionStatsCacheHit')} value={percent(stats.cacheHitPercent)} />
        <Row label={t('sessionStatsUncachedInput')} value={`${number.format(stats.uncachedInputTokens)} tok`} />
        <Row label={t('sessionStatsCacheRead')} value={`${number.format(stats.cacheReadTokens)} tok`} />
        <Row label={t('sessionStatsOutput')} value={`${number.format(stats.outputTokens)} tok`} />
      </div>
    </>
  )
}

const ContextRows = ({ stats }: { stats: ConversationStats }) => {
  const t = useTranslate()
  const used = stats.contextUsedTokens
  return (
    <>
      <div className={styles.contextHeader}>
        <span>
          {t('sessionStatsContextUsed')} {percent(stats.contextPercent)}
        </span>
        <span>
          ~{compact(used)} / {compact(stats.contextWindow)}
        </span>
      </div>
      <div className={styles.bar} aria-hidden>
        <span
          className={styles.segmentMessages}
          style={{ width: `${stats.contextPercent ?? 0}%` }}
        />
      </div>
      <div className={styles.rows}>
        <div className={styles.legendRow}>
          <span className={styles.legendLabel}>
            <span className={styles.swatchSystem} />
            {t('sessionStatsSystemPrompt')}
          </span>
          <span>—</span>
        </div>
        <div className={styles.legendRow}>
          <span className={styles.legendLabel}>
            <span className={styles.swatchTools} />
            {t('sessionStatsToolDefinitions')}
          </span>
          <span>—</span>
        </div>
        <div className={styles.legendRow}>
          <span className={styles.legendLabel}>
            <span className={styles.swatchMessages} />
            {t('sessionStatsMessages')}
          </span>
          <span>~{compact(used)} tok</span>
        </div>
      </div>
    </>
  )
}

/** 输入框底部的会话统计摘要；点击打开完整统计。 */
export const SessionStats = ({ session }: { session: Session }) => {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<StatsTab>('overview')
  const stats = useMemo(() => computeConversationStats(session), [session])

  return (
    <>
      <button
        type="button"
        className={styles.summary}
        aria-label={t('sessionStats')}
        onClick={() => setOpen(true)}
      >
        <span>{t('sessionStatsRounds', { rounds: stats.rounds, steps: stats.steps })}</span>
        <span>·</span>
        <span>{stats.tps === null ? '—' : `${stats.tps.toFixed(0)} tok/s`}</span>
        <span>·</span>
        <span>{compact(stats.totalTokens)} tok</span>
        <span>·</span>
        <span>{percent(stats.contextPercent)}</span>
      </button>
      {open ? (
        <Modal
          title={
            <div className={styles.titleRow}>
              <span>{t('sessionStats')}</span>
              <span className={styles.titleMeta}>
                {t('sessionStatsRounds', { rounds: stats.rounds, steps: stats.steps })}
              </span>
            </div>
          }
          closable
          onClose={() => setOpen(false)}
        >
          <div className={styles.tabs} role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'overview'}
              className={styles.tab}
              data-active={tab === 'overview' || undefined}
              onClick={() => setTab('overview')}
            >
              {t('sessionStatsTabOverview')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'tokens'}
              className={styles.tab}
              data-active={tab === 'tokens' || undefined}
              onClick={() => setTab('tokens')}
            >
              {t('sessionStatsTabTokens')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'context'}
              className={styles.tab}
              data-active={tab === 'context' || undefined}
              onClick={() => setTab('context')}
            >
              {t('sessionStatsTabContext')}
            </button>
          </div>
          {tab === 'overview' ? <OverviewRows stats={stats} /> : null}
          {tab === 'tokens' ? <TokenRows stats={stats} /> : null}
          {tab === 'context' ? <ContextRows stats={stats} /> : null}
        </Modal>
      ) : null}
    </>
  )
}
