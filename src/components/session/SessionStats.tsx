import { useMemo, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { computeConversationStats, type ConversationStats } from '../../services/chat/stats.js'
import type { Session } from '../../services/chat/types.js'
import { Modal } from '../base/Modal.js'
import styles from './SessionStats.module.css'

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

const StatsRows = ({ stats }: { stats: ConversationStats }) => {
  const t = useTranslate()
  return (
    <div className={styles.rows}>
      <div className={styles.row}>
        <span>{t('sessionStatsModelTime')}</span>
        <span>{stats.modelMs > 0 ? duration(stats.modelMs) : '—'}</span>
      </div>
      <div className={styles.row}>
        <span>{t('sessionStatsToolTime')}</span>
        <span>{stats.toolMs === null ? '—' : duration(stats.toolMs)}</span>
      </div>
      <div className={styles.row}>
        <span>{t('sessionStatsTtft')}</span>
        <span>{stats.ttftMs === null ? '—' : `${(stats.ttftMs / 1000).toFixed(1)}秒`}</span>
      </div>
      <div className={styles.row}>
        <span>{t('sessionStatsTps')}</span>
        <span>{stats.tps === null ? '—' : `${stats.tps.toFixed(0)} tok/s`}</span>
      </div>
      <div className={styles.row}>
        <span>{t('sessionStatsTokens')}</span>
        <span>{compact(stats.totalTokens)}</span>
      </div>
      <div className={styles.row}>
        <span>{t('sessionStatsCacheHit')}</span>
        <span>{percent(stats.cacheHitPercent)}</span>
      </div>
      <div className={styles.row}>
        <span>{t('sessionStatsContext')}</span>
        <span>{percent(stats.contextPercent)}</span>
      </div>
    </div>
  )
}

/** 输入框底部的会话统计摘要；点击打开完整统计。 */
export const SessionStats = ({ session }: { session: Session }) => {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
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
        <Modal title={t('sessionStats')} closable onClose={() => setOpen(false)}>
          <div className={styles.modalHeader}>
            <span>{t('sessionStatsRounds', { rounds: stats.rounds, steps: stats.steps })}</span>
          </div>
          <StatsRows stats={stats} />
        </Modal>
      ) : null}
    </>
  )
}
