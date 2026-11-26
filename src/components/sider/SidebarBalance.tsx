import { useEffect } from 'react'
import { create } from 'zustand'
import { useTranslate } from '../../i18n/index.js'
import { callHost } from '../../mychu/bridge.js'
import styles from './Sider.module.css'

// The drawer may unmount while a query is still in flight. Keep its state for the page lifetime.
const useBalance = create<{
  amount: string | null
  hidden: boolean
  phase: 'idle' | 'loading' | 'ready' | 'failed'
}>(() => ({ amount: null, hidden: false, phase: 'idle' }))

async function refreshBalance() {
  if (useBalance.getState().phase === 'loading') {
    return
  }
  useBalance.setState({ phase: 'loading' })
  try {
    const result = await callHost<{ totalBalance?: string }>('balance.get')
    const amount = typeof result?.totalBalance === 'string' ? result.totalBalance.trim() : ''
    if (amount) {
      useBalance.setState({ amount, phase: 'ready' })
    } else {
      useBalance.setState({ phase: 'failed' })
    }
  } catch {
    useBalance.setState({ phase: 'failed' })
  }
}

export function SidebarBalance() {
  const t = useTranslate()
  const { amount, hidden, phase } = useBalance()
  useEffect(() => {
    void refreshBalance()
  }, [])

  if (amount === null && phase !== 'failed') {
    return (
      <div className={styles.balanceRow} role="status">
        <span className={styles.balanceLabel}>{t('balanceLabel')}</span>
        <span className={styles.balanceValue}>{t('balanceLoading')}</span>
      </div>
    )
  }
  if (amount === null) {
    return (
      <button
        type="button"
        className={styles.balanceRow}
        onClick={refreshBalance}
        aria-label={t('balanceRetry')}
      >
        <span className={styles.balanceLabel}>{t('balanceLabel')}</span>
        <span className={styles.balanceValue}>{t('retry')}</span>
      </button>
    )
  }
  return (
    <button
      type="button"
      className={styles.balanceRow}
      aria-label={hidden ? t('balanceShow') : t('balanceHide', { amount })}
      onClick={() => useBalance.setState((state) => ({ hidden: !state.hidden }))}
    >
      <span className={styles.balanceLabel}>{t('balanceLabel')}</span>
      <span className={styles.balanceValue}>{hidden ? '￥***' : `￥${amount}`}</span>
    </button>
  )
}
