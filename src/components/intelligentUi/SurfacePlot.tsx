import { useEffect, useRef, useState } from 'react'
import Chart, { type ChartData } from 'chart.js/auto'
import { materialColor } from '../../app/materialTheme.js'
import { useTheme } from '../../app/theme.js'
import { useTranslate } from '../../i18n/index.js'
import type { PlotData } from '../../services/intelligentUi/visualSchema.js'
import { Button } from '../base/Button.js'
import { DataTable } from './DataTable.js'
import styles from './IntelligentUi.module.css'

const getPalette = () =>
  (
    [
      'primary',
      'tertiary',
      'secondary',
      'on-primary-container',
      'on-tertiary-container',
      'error',
    ] as const
  ).map(materialColor)

function chartData(data: PlotData): ChartData {
  const palette = getPalette()
  const circular = data.type === 'pie' || data.type === 'doughnut'
  return {
    labels: data.labels,
    datasets: data.series.map(({ label, values }, index) => ({
      label,
      data: values,
      borderColor: palette[index],
      backgroundColor: circular
        ? values.map((_, i) => palette[i % palette.length])
        : palette[index],
      pointRadius: 2,
      borderWidth: 2,
    })),
  }
}

export function SurfacePlot({ label, data }: { label: string; data: PlotData }) {
  const t = useTranslate()
  const theme = useTheme()
  const canvas = useRef<HTMLCanvasElement>(null)
  const chart = useRef<Chart | null>(null)
  const live = useRef(data)
  const [failed, setFailed] = useState(false)
  const [hidden, setHidden] = useState<Set<number>>(() => new Set())
  const circular = data.type === 'pie' || data.type === 'doughnut'
  const labels = circular ? data.labels : data.series.map((series) => series.label)
  const showLegend = circular || labels.length !== 1 || labels[0] !== label
  live.current = data
  useEffect(() => {
    if (!canvas.current) {
      return undefined
    }
    const ink = materialColor('on-surface')
    const muted = materialColor('on-surface-variant')
    const outline = materialColor('outline-variant')
    const cartesian = data.type === 'bar' || data.type === 'line'
    const grid = { color: outline }
    const font = {
      family: getComputedStyle(document.body).fontFamily,
      size: Math.round(parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.75),
    }
    const ticks = { color: muted, font }
    try {
      const instance = new Chart(canvas.current, {
        type: data.type,
        data: chartData(live.current),
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          color: ink,
          layout: { padding: { top: 6, right: 8, bottom: 4, left: 8 } },
          elements: data.type === 'bar' ? { bar: { borderRadius: 6 } } : undefined,
          plugins: { legend: { display: false } },
          scales: cartesian
            ? { x: { grid, ticks }, y: { grid, ticks } }
            : data.type === 'radar'
              ? { r: { grid, angleLines: grid, pointLabels: { color: ink, font }, ticks } }
              : undefined,
          interaction: { mode: 'nearest', intersect: false },
        },
      })
      chart.current = instance
      setFailed(!instance.ctx)
      return () => {
        instance.destroy()
        chart.current = null
      }
    } catch {
      setFailed(true)
      return undefined
    }
  }, [data.type, theme])

  useEffect(() => {
    const instance = chart.current
    if (!instance?.ctx) {
      return
    }
    instance.data = chartData(data)
    const items = circular ? data.labels : data.series.map((series) => series.label)
    items.forEach((_, index) => {
      const visible = !hidden.has(index)
      if (circular) {
        if (instance.getDataVisibility(index) !== visible) {
          instance.toggleDataVisibility(index)
        }
      } else {
        instance.setDatasetVisibility(index, visible)
      }
    })
    instance.update('none')
  }, [data, circular, hidden, theme])

  const table = (
    <DataTable
      columns={[t('intelligentUiCategory'), ...data.series.map(({ label }) => label)]}
      rows={data.labels.map((point, index) => [
        point,
        ...data.series.map(({ values }) => values[index]),
      ])}
    />
  )
  const palette = getPalette()
  return (
    <section className={styles.surfaceStack} aria-label={label}>
      <strong className={styles.widgetHeading}>{label}</strong>
      {failed && table}
      {!failed && showLegend && (
        <div className={styles.plotLegend}>
          {labels.map((name, index) => (
            <Button
              key={index}
              className={styles.plotLegendItem}
              size="s"
              variant="outlined"
              aria-pressed={!hidden.has(index)}
              onClick={() =>
                setHidden((previous) => {
                  const next = new Set(previous)
                  if (!next.delete(index)) {
                    next.add(index)
                  }
                  return next
                })
              }
            >
              <span
                className={styles.plotSwatch}
                style={{ backgroundColor: palette[index % palette.length] }}
                aria-hidden="true"
              />
              {name}
            </Button>
          ))}
        </div>
      )}
      <div className={styles.surfaceCanvas} hidden={failed}>
        <canvas ref={canvas} role="img" aria-label={label} />
      </div>
      {!failed && (
        <details className={styles.chartDetails}>
          <summary>{t('intelligentUiViewData')}</summary>
          {table}
        </details>
      )}
    </section>
  )
}
