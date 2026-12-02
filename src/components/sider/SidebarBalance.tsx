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

  const currency = (
    <span className={styles.balanceCurrency} aria-hidden="true">
      ￥
    </span>
  )
  if (amount === null && phase !== 'failed') {
    return (
      <span className={styles.balance} role="status">
        {currency}
        <span className="mychu-shimmer-text">{t('balanceLoading')}</span>
      </span>
    )
  }
  if (amount === null) {
    return (
      <button
        type="button"
        className={styles.balance}
        onClick={refreshBalance}
        aria-label={t('balanceRetry')}
      >
        {currency}
        {t('retry')}
      </button>
    )
  }
  return (
    <button
      type="button"
      className={styles.balance}
      aria-label={hidden ? t('balanceShow') : t('balanceHide', { amount })}
      onClick={() => useBalance.setState((state) => ({ hidden: !state.hidden }))}
    >
      {currency}
      {hidden ? '***' : amount}
    </button>
  )
}
