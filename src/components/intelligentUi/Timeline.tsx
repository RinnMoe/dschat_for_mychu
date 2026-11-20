import { useEffect, useMemo, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import type { TimelineWidget } from '../../services/intelligentUi/nativeSchema.js'
import { bubbleSortFrames } from '../../services/intelligentUi/timeline.js'
import { Button } from '../base/Button.js'
import styles from './IntelligentUi.module.css'

const PLAYBACK_INTERVAL = 700

export function Timeline({ widget }: { widget: TimelineWidget }) {
  const t = useTranslate()
  const [randomized, setRandomized] = useState<number[] | null>(null)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const modelFrames = 'frames' in widget ? widget.frames : null
  const input = 'values' in widget ? (randomized ?? widget.values) : null
  const frames = useMemo(() => {
    if (!input) {
      return modelFrames ?? []
    }
    return bubbleSortFrames(input, (event) => {
      switch (event.type) {
        case 'start':
          return t('intelligentUiSortStart')
        case 'compare':
          return t('intelligentUiSortCompare', { left: event.left, right: event.right })
        case 'swap':
          return t('intelligentUiSortSwap', { left: event.left, right: event.right })
        case 'done':
          return t('intelligentUiSortDone')
      }
    })
  }, [input, modelFrames, t])
  const end = frames.length - 1
  const step = Math.min(index, end)
  const running = playing && step < end
  const frame = frames[step]
  const move = (next: number) => {
    setPlaying(false)
    setIndex(Math.min(Math.max(next, 0), end))
  }

  useEffect(() => {
    if (!running) {
      return undefined
    }
    const timer = window.setTimeout(() => setIndex(step + 1), PLAYBACK_INTERVAL)
    return () => window.clearTimeout(timer)
  }, [running, step])

  useEffect(() => {
    const pauseWhenHidden = () => {
      if (document.hidden) {
        setPlaying(false)
      }
    }
    document.addEventListener('visibilitychange', pauseWhenHidden)
    return () => document.removeEventListener('visibilitychange', pauseWhenHidden)
  }, [])

  return (
    <div className={styles.widgetFlow}>
      <div className={styles.axis}>
        {t('intelligentUiStep', { current: step + 1, total: frames.length })}
      </div>
      <ol className={styles.sequence} aria-label={t('intelligentUiSequence')}>
        {frame.values.map((value, position) => (
          <li
            key={position}
            data-focus={frame.focus?.includes(position) || undefined}
            data-settled={frame.settled?.includes(position) || undefined}
          >
            {value}
          </li>
        ))}
      </ol>
      <progress
        className={styles.progress}
        aria-label={t('intelligentUiProgress')}
        value={end > 0 ? step : 1}
        max={end || 1}
      />
      <p className={styles.insight} aria-live={running ? 'off' : 'polite'}>
        {frame.text}
      </p>
      <div className={styles.transport}>
        <Button size="m" variant="outlined" disabled={step === 0} onClick={() => move(step - 1)}>
          {t('intelligentUiPrevious')}
        </Button>
        <Button
          size="m"
          disabled={end === 0}
          onClick={() => {
            if (!running && step === end) {
              setIndex(0)
            }
            setPlaying(!running)
          }}
        >
          {t(running ? 'intelligentUiPause' : 'intelligentUiPlay')}
        </Button>
        <Button size="m" variant="outlined" disabled={step === end} onClick={() => move(step + 1)}>
          {t('intelligentUiNext')}
        </Button>
      </div>
      <div className={styles.actions}>
        <Button
          size="m"
          variant="outlined"
          className={styles.textAction}
          disabled={step === end}
          onClick={() => move(step + 5)}
        >
          {t('intelligentUiForward')}
        </Button>
        <Button size="m" variant="outlined" className={styles.textAction} onClick={() => move(0)}>
          {t('intelligentUiReset')}
        </Button>
        {input && (
          <Button
            size="m"
            variant="outlined"
            className={styles.textAction}
            onClick={() => {
              setRandomized(input.map(() => 1 + Math.floor(Math.random() * 99)))
              move(0)
            }}
          >
            {t('intelligentUiRandom')}
          </Button>
        )}
      </div>
    </div>
  )
}
