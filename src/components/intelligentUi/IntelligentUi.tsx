import { useId } from 'react'
import { useTranslate } from '../../i18n/index.js'
import type { Activity } from '../../services/intelligentUi/replyParts.js'
import type { NativeWidget } from '../../services/intelligentUi/nativeSchema.js'
import { Dashboard } from './Dashboard.js'
import { Followup, type SubmitFollowup } from './Followup.js'
import { Timeline } from './Timeline.js'
import { DataTable } from './DataTable.js'
import { OpenWidget } from './OpenWidget.js'
import { Surface } from './Surface.js'
import styles from './IntelligentUi.module.css'

type Bar = Extract<NativeWidget, { type: 'bar' }>

function BarChart({ data, unit, title }: Bar) {
  const scale = Math.max(...data.map(({ value }) => Math.abs(value)), 1)
  const minimum = Math.min(0, ...data.map(({ value }) => value / scale))
  const maximum = Math.max(0, ...data.map(({ value }) => value / scale))
  const range = maximum - minimum || 1
  const zero = (-minimum / range) * 100
  const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 })
  return (
    <ul className={styles.chart} role="list" aria-label={title}>
      {data.map(({ label, value }, index) => {
        const width = (Math.abs(value / scale) / range) * 100
        return (
          <li key={index} className={styles.barRow}>
            <div className={styles.barLegend}>
              <span>{label}</span>
              <strong>
                {format.format(value)}
                {unit ? ' ' + unit : ''}
              </strong>
            </div>
            <div className={styles.track} aria-hidden="true">
              <span className={styles.zero} style={{ left: zero + '%' }} />
              <span
                className={styles.bar}
                data-negative={value < 0 || undefined}
                style={{ left: (value < 0 ? zero - width : zero) + '%', width: width + '%' }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function NativeContent({
  widget,
  title,
  titleId,
  onFollowup,
}: {
  widget: Exclude<NativeWidget, { type: 'surface' }>
  title: string
  titleId?: string
  onFollowup?: SubmitFollowup
}) {
  switch (widget.type) {
    case 'dashboard':
      return <Dashboard {...widget} />
    case 'timeline':
      return <Timeline widget={widget} />
    case 'followup':
      return <Followup {...widget} onSubmit={onFollowup} />
    case 'table':
    case 'bar': {
      const label = title === widget.title ? undefined : widget.title
      return (
        <div className={styles.surfaceStack}>
          {widget.type === 'table' ? (
            <DataTable {...widget} label={label} titleId={label ? undefined : titleId} />
          ) : (
            <>
              {label && <strong className={styles.widgetHeading}>{label}</strong>}
              <BarChart {...widget} title={label} />
            </>
          )}
          {widget.source && <p className={styles.description}>{widget.source}</p>}
        </div>
      )
    }
  }
}

export function IntelligentUi({
  activity,
  onFollowup,
}: {
  activity: Activity
  onFollowup?: SubmitFollowup
}) {
  const t = useTranslate()
  const titleId = useId()
  if (!activity.title && activity.kind === 'pending') {
    return null
  }

  return (
    <section
      className={styles.themeScope + ' ' + styles.card}
      aria-labelledby={activity.title ? titleId : undefined}
    >
      {activity.title && (
        <h3 id={titleId} className={styles.title}>
          {activity.title}
        </h3>
      )}
      {activity.kind === 'native' ? (
        activity.widgets.map((widget, index) => (
          <div key={index} className={styles.nativeItem}>
            {widget.type === 'surface' ? (
              <Surface
                widget={widget}
                title={activity.title}
                summary={activity.summary}
                complete={activity.complete}
                onFollowup={onFollowup}
              />
            ) : (
              <NativeContent
                widget={widget}
                title={activity.title}
                titleId={activity.title ? titleId : undefined}
                onFollowup={activity.complete ? onFollowup : undefined}
              />
            )}
          </div>
        ))
      ) : activity.kind === 'sandbox' ? (
        <OpenWidget
          content={activity.content}
          title={activity.title}
          summary={activity.summary}
          onFollowup={onFollowup}
        />
      ) : (
        <p className={styles.description}>
          {activity.summary ||
            t(activity.kind === 'pending' ? 'intelligentUiGenerating' : 'intelligentUiUnavailable')}
        </p>
      )}
    </section>
  )
}
