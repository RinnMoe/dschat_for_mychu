import { useId, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { useTranslate } from '../../i18n/index.js'
import type { DashboardWidget } from '../../services/intelligentUi/nativeSchema.js'
import styles from './IntelligentUi.module.css'

function Filter({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string
  options: string[]
  selected: number
  onSelect: (index: number) => void
}) {
  const name = useId()
  if (options.length < 2) {
    return null
  }
  return (
    <fieldset className={styles.filters}>
      <legend>{label}</legend>
      <div className={styles.choices}>
        {options.map((option, index) => (
          <label key={index}>
            <input
              type="radio"
              name={name}
              checked={selected === index}
              onChange={() => onSelect(index)}
            />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

const compact = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
const percent = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
})
const plotWidth = 340
const plotHeight = 128
const inset = 8

function Trend({
  points,
  values,
  metric,
  unit,
}: {
  points: string[]
  values: number[]
  metric: string
  unit: string
}) {
  const t = useTranslate()
  const last = values.length - 1
  const [selected, setSelected] = useState(last)
  const active = Math.min(selected, last)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const top = max === min ? max + 1 : max
  const bottom = min === max ? min - 1 : min
  const width = plotWidth - inset * 2
  const height = plotHeight - inset * 2
  const x = (index: number) => (last ? inset + (index / last) * width : plotWidth / 2)
  const y = (value: number) => inset + ((top - value) / (top - bottom)) * height

  function inspect(event: MouseEvent<SVGSVGElement> | PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    if (!bounds.width) {
      return
    }
    const fraction = (((event.clientX - bounds.left) / bounds.width) * plotWidth - inset) / width
    setSelected(Math.round(Math.max(0, Math.min(1, fraction)) * last))
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const keySteps: Record<string, number> = {
      ArrowLeft: active - 1,
      ArrowRight: active + 1,
      Home: 0,
      End: last,
    }
    if (Object.hasOwn(keySteps, event.key)) {
      event.preventDefault()
      setSelected(Math.max(0, Math.min(last, keySteps[event.key])))
    }
  }

  return (
    <>
      <div
        className={styles.trend}
        role="group"
        aria-label={t('intelligentUiInspect', { metric })}
        tabIndex={0}
        onKeyDown={move}
      >
        <output className={styles.pointValue}>
          <span>{points[active]}</span>{' '}
          <strong>
            {compact.format(values[active])}
            {unit}
          </strong>
        </output>
        <svg
          viewBox={'0 0 ' + plotWidth + ' ' + plotHeight}
          aria-hidden="true"
          onClick={inspect}
          onPointerMove={(event) => {
            if (event.pointerType === 'mouse') {
              inspect(event)
            }
          }}
        >
          <path
            className={styles.gridLines}
            d={[0, 0.5, 1]
              .map((p) => {
                const line = inset + p * height
                return 'M' + inset + ',' + line + ' H' + (plotWidth - inset)
              })
              .join(' ')}
          />
          <polyline
            className={styles.trendLine}
            points={values.map((value, index) => x(index) + ',' + y(value)).join(' ')}
          />
          <line
            className={styles.gridLines}
            x1={x(active)}
            x2={x(active)}
            y1={inset}
            y2={plotHeight - inset}
          />
          <circle className={styles.dataPoint} cx={x(active)} cy={y(values[active])} r="4.5" />
        </svg>
        {last > 0 && (
          <div className={styles.axis}>
            <span>{points[0]}</span>
            <span>{points[last]}</span>
          </div>
        )}
      </div>
      <details className={styles.chartDetails}>
        <summary>{t('intelligentUiViewData')}</summary>
        <div
          className={styles.tableScroll}
          role="region"
          aria-label={t('intelligentUiViewData')}
          tabIndex={0}
        >
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t('intelligentUiPeriod')}</th>
                <th scope="col">
                  {metric}
                  {unit && ' (' + unit.trim() + ')'}
                </th>
              </tr>
            </thead>
            <tbody>
              {points.map((point, index) => (
                <tr key={index}>
                  <th scope="row">{point}</th>
                  <td>{compact.format(values[index])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}

export function Dashboard({ metrics, periods, source }: DashboardWidget) {
  const t = useTranslate()
  const [periodIndex, setPeriodIndex] = useState(0)
  const [metricId, setMetricId] = useState(periods[0].series[0].metric)
  const period = periods[periodIndex]
  const available = period.series.flatMap(({ metric, values }) => {
    const descriptor = metrics.find(({ id }) => id === metric)
    return descriptor ? [{ ...descriptor, values }] : []
  })
  const metricIndex = Math.max(
    0,
    available.findIndex(({ id }) => id === metricId)
  )
  const { label, unit, values } = available[metricIndex]
  const suffix = unit ? ' ' + unit : ''
  const first = values[0]
  const last = values[values.length - 1]
  const total = values.reduce((sum, value) => sum + value, 0)
  const change = first === 0 || values.length === 1 ? undefined : (last - first) / Math.abs(first)

  return (
    <div className={styles.widgetFlow}>
      <Filter
        label={t('intelligentUiRange')}
        options={periods.map((item) => item.label)}
        selected={periodIndex}
        onSelect={setPeriodIndex}
      />
      <dl className={styles.stats}>
        <div>
          <dt>{t('intelligentUiLatest', { metric: label })}</dt>
          <dd>
            {compact.format(last)}
            {suffix}
          </dd>
        </div>
        <div>
          <dt>{t('intelligentUiTotal')}</dt>
          <dd>
            {compact.format(total)}
            {suffix}
          </dd>
        </div>
      </dl>
      <Filter
        label={t('intelligentUiMetric')}
        options={available.map((metric) => metric.label)}
        selected={metricIndex}
        onSelect={(index) => setMetricId(available[index].id)}
      />
      <Trend
        key={periodIndex + '-' + metricIndex}
        points={period.points}
        values={values}
        metric={label}
        unit={suffix}
      />
      <p className={styles.insight}>
        <strong>{t('intelligentUiInsight')}</strong>{' '}
        {change === undefined
          ? t('intelligentUiNoChange')
          : t('intelligentUiChange', { metric: label, change: percent.format(change) })}
      </p>
      <p className={styles.description}>{source}</p>
    </div>
  )
}
