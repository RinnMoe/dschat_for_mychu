import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import * as z from 'zod'
import { useTranslate } from '../../i18n/index.js'
import {
  followupTextSchema,
  nativeWidgetSchema,
} from '../../services/intelligentUi/nativeSchema.js'
import {
  displayValue,
  readBinding,
  surfaceStateSchema,
  type SurfaceState,
} from '../../services/intelligentUi/surfaceData.js'
import type {
  Surface as SurfaceSpec,
  SurfaceAction,
  SurfaceEvent,
  SurfaceNode,
  SurfaceText,
} from '../../services/intelligentUi/surfaceSchema.js'
import { widgetLink } from '../../services/intelligentUi/schema.js'
import { createWidgetProgram } from '../../services/intelligentUi/widgetProgram.js'
import { copyText } from '../../utils/clipboard.js'
import { Button } from '../base/Button.js'
import { DataTable } from './DataTable.js'
import type { SubmitFollowup } from './Followup.js'
import { Timeline } from './Timeline.js'
import { SurfaceVisual } from './SurfaceVisual.js'
import { saveIntelligentUiHtml } from '../../services/intelligentUi/saveSurfaceHtml.js'
import styles from './IntelligentUi.module.css'

type Field = Extract<SurfaceNode, { kind: 'field' }>
const cells = z.array(z.array(z.union([z.string(), z.number()])).max(12)).max(120)
const resolve = (value: SurfaceText, state: SurfaceState) =>
  typeof value === 'string' ? value : displayValue(readBinding(state, value.bind))

function SurfaceField({
  node,
  state,
  update,
}: {
  node: Field
  state: SurfaceState
  update: (event: SurfaceEvent) => void
}) {
  const inputId = useId()
  const value = readBinding(state, node.bind)
  const text = displayValue(value)
  const send = (next: SurfaceEvent['value']) =>
    update({ name: node.id, bind: node.bind, value: next })
  const label = <span className={styles.fieldLabel}>{node.label}</span>
  const rangeMin = node.min ?? 0
  const rangeMax = node.max ?? 100
  const rangePercent = (Number(text) - rangeMin) / (rangeMax - rangeMin || 1)

  if (node.control === 'checkbox') {
    return (
      <label className={styles.checkboxField}>
        <input
          type="checkbox"
          name={node.bind}
          checked={value === true}
          required={node.required}
          onChange={(e) => send(e.target.checked)}
        />
        {label}
      </label>
    )
  }
  if (node.control === 'range') {
    return (
      <div className={styles.rangeField}>
        <label htmlFor={inputId} className={styles.fieldLabel}>
          {node.label}
        </label>
        <output htmlFor={inputId}>{text}</output>
        <input
          id={inputId}
          name={node.bind}
          type="range"
          min={node.min}
          max={node.max}
          step={node.step}
          value={text}
          className={styles.materialRange}
          style={
            {
              '--range-progress': `${100 * Math.max(0, Math.min(1, rangePercent))}%`,
            } as CSSProperties
          }
          onChange={(e) => send(e.target.valueAsNumber)}
        />
      </div>
    )
  }
  const shared = {
    className: styles.customPrompt,
    required: node.required,
    name: node.bind,
    autoComplete: 'off',
  }
  return (
    <label className={styles.surfaceField}>
      {label}
      {node.control === 'select' ? (
        <span className={styles.selectField}>
          <select {...shared} value={text} onChange={(e) => send(e.target.value)}>
            <option value="" disabled />
            {node.options?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </span>
      ) : node.control === 'textarea' ? (
        <textarea
          {...shared}
          value={text}
          maxLength={1600}
          onChange={(e) => send(e.target.value)}
        />
      ) : node.control === 'date' ? (
        <input
          {...shared}
          type="date"
          value={text}
          onInput={(event) => send(event.currentTarget.value)}
        />
      ) : (
        <input
          {...shared}
          type={node.control}
          value={text}
          maxLength={1600}
          min={node.min}
          max={node.max}
          step={node.step}
          onChange={(e) =>
            send(
              node.control === 'number'
                ? e.target.value
                  ? e.target.valueAsNumber
                  : null
                : e.target.value
            )
          }
        />
      )}
    </label>
  )
}

export function Surface({
  widget,
  title,
  summary,
  complete,
  onFollowup,
  portable = false,
}: {
  widget: SurfaceSpec
  title: string
  summary: string
  complete: boolean
  onFollowup?: SubmitFollowup
  portable?: boolean
}) {
  const t = useTranslate()
  const [state, setState] = useState(widget.state)
  const [epoch, setEpoch] = useState(0)
  const [failed, setFailed] = useState(false)
  const [status, setStatus] = useState('')
  const [ready, setReady] = useState(!widget.program)
  const [playing, setPlaying] = useState(false)
  const [working, setWorking] = useState(false)
  const optimistic = useRef<SurfaceState>({})
  const program = useRef<ReturnType<typeof createWidgetProgram>>(null)
  const form = useRef<HTMLFormElement>(null)
  const initialState = useRef(widget.state)
  const nodes = new Map(widget.nodes.map((node) => [node.id, node]))

  useEffect(() => {
    if (!widget.program || !complete) {
      return undefined
    }
    const running = createWidgetProgram(
      { type: 'init', source: widget.program, initial: initialState.current },
      (data, pending) => {
        const result = surfaceStateSchema.safeParse(data.type === 'state' ? data.state : null)
        if (result.success) {
          if (pending === 0) {
            optimistic.current = {}
          }
          setState({ ...result.data, ...optimistic.current })
          setWorking(pending > 0)
          setReady(true)
        } else {
          setFailed(true)
        }
      },
      () => setFailed(true)
    )
    program.current = running
    return () => {
      program.current = null
      running?.stop()
    }
  }, [widget.program, complete, epoch])

  useEffect(() => {
    if (!widget.interval || !playing || !ready || failed) {
      return undefined
    }
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        program.current?.dispatch({ name: 'tick', value: widget.interval })
      }
    }, widget.interval)
    return () => window.clearInterval(timer)
  }, [widget.interval, playing, ready, failed])

  function update(event: SurfaceEvent) {
    if (widget.program) {
      if (!ready || !program.current?.dispatch(event)) {
        return
      }
      setWorking(true)
      if (event.bind && event.value !== undefined) {
        optimistic.current = { ...optimistic.current, [event.bind]: event.value }
        setState((previous) => ({ ...previous, ...optimistic.current }))
      }
    } else if (event.bind && event.value !== undefined) {
      const { bind, value } = event
      setState((previous) => ({ ...previous, [bind]: value }))
    }
  }

  async function perform(action: SurfaceAction) {
    setStatus('')
    switch (action.type) {
      case 'dispatch':
        update({ name: action.name })
        break
      case 'reset':
        setPlaying(false)
        optimistic.current = {}
        setWorking(false)
        setFailed(false)
        setReady(!widget.program)
        setState(initialState.current)
        setEpoch((previous) => previous + 1)
        break
      case 'copy':
        setStatus(t((await copyText(resolve(action.text, state))) ? 'copied' : 'copyFailed'))
        break
      case 'sendPrompt': {
        if (action.validate !== false && !form.current?.reportValidity()) {
          return
        }
        const value = followupTextSchema.safeParse(resolve(action.text, state))
        if (!value.success || !onFollowup?.(value.data)) {
          setStatus(t('intelligentUiSendFailed'))
        }
        break
      }
      case 'saveHtml':
        try {
          await saveIntelligentUiHtml(title, summary, { ...widget, state })
        } catch {
          setStatus(t('intelligentUiExportFailed'))
        }
        break
      case 'openLink':
        break
    }
  }

  function render(node: SurfaceNode): ReactNode {
    switch (node.kind) {
      case 'stack':
      case 'row': {
        const layout =
          node.kind === 'stack'
            ? styles.surfaceStack
            : node.children.every((id) => nodes.get(id)?.kind === 'button')
              ? styles.actions
              : styles.surfaceRow
        return <div className={layout}>{node.children.map(renderById)}</div>
      }
      case 'text':
        return <p className={styles.surfaceText}>{resolve(node.value, state)}</p>
      case 'metric':
        return (
          <div className={styles.surfaceMetric}>
            <span>{node.label}</span>
            <strong>
              {resolve(node.value, state)}
              {node.unit && ' ' + node.unit}
            </strong>
          </div>
        )
      case 'field':
        return <SurfaceField node={node} state={state} update={update} />
      case 'button': {
        if (node.action.type === 'openLink') {
          const href = widgetLink(resolve(node.action.url, state))?.href
          return href && complete ? (
            <a
              className={styles.outboundLink}
              href={href}
              rel="noopener noreferrer"
              target="_blank"
            >
              {node.label}
            </a>
          ) : null
        }
        if (portable && (node.action.type === 'saveHtml' || node.action.type === 'sendPrompt')) {
          return null
        }
        const disabled =
          !complete ||
          !ready ||
          (node.action.type === 'sendPrompt' && (!onFollowup || working)) ||
          ((node.action.type === 'copy' || node.action.type === 'saveHtml') && working) ||
          (node.action.type === 'dispatch' && !widget.program)
        return (
          <Button
            size="m"
            variant={node.action.type === 'sendPrompt' ? 'primary' : 'outlined'}
            className={
              node.action.type === 'reset' || node.action.type === 'saveHtml'
                ? styles.textAction
                : styles.surfaceButton
            }
            disabled={disabled}
            onClick={() => void perform(node.action)}
          >
            {node.label}
          </Button>
        )
      }
      case 'table': {
        const rows = cells.safeParse(readBinding(state, node.rows))
        return rows.success && rows.data.every((row) => row.length === node.columns.length) ? (
          <DataTable
            label={node.label}
            columns={node.columns}
            rows={rows.data}
            search={node.search}
            csv={node.csv}
          />
        ) : (
          <p className={styles.description}>{t('intelligentUiUnavailable')}</p>
        )
      }
      case 'timeline': {
        const timeline = nativeWidgetSchema.safeParse(readBinding(state, node.data))
        return timeline.success && timeline.data.type === 'timeline' ? (
          <section className={styles.surfaceStack} aria-label={node.label}>
            <strong className={styles.widgetHeading}>{node.label}</strong>
            <Timeline widget={timeline.data} />
          </section>
        ) : (
          <p className={styles.description}>{t('intelligentUiUnavailable')}</p>
        )
      }
      default:
        return (
          <SurfaceVisual kind={node.kind} label={node.label} data={readBinding(state, node.data)} />
        )
    }
  }

  function renderById(id: string) {
    const node = nodes.get(id)
    return node && (!node.visible || readBinding(state, node.visible) === true) ? (
      <div key={id} className={styles.surfaceNode}>
        {render(node)}
      </div>
    ) : null
  }

  if (failed) {
    return (
      <div className={styles.surfaceStack}>
        <p className={styles.description}>{summary}</p>
        <Button size="s" variant="outlined" onClick={() => void perform({ type: 'reset' })}>
          {t('intelligentUiReset')}
        </Button>
      </div>
    )
  }
  const canPlay = widget.interval && complete && ready
  const canExport =
    !portable &&
    complete &&
    ready &&
    !widget.nodes.some((node) => node.kind === 'button' && node.action.type === 'saveHtml')
  return (
    <form ref={form} className={styles.surfaceStack} onSubmit={(event) => event.preventDefault()}>
      <fieldset className={styles.surfaceFields} disabled={!complete || !ready}>
        {renderById(widget.root)}
      </fieldset>
      {(canPlay || canExport) && (
        <div className={styles.utilityBar}>
          {canPlay && (
            <Button
              size="s"
              variant="outlined"
              className={styles.surfaceButton}
              aria-pressed={playing}
              onClick={() => setPlaying(!playing)}
            >
              {t(playing ? 'intelligentUiPause' : 'intelligentUiPlay')}
            </Button>
          )}
          {canExport && (
            <Button
              size="s"
              variant="outlined"
              className={styles.textAction}
              disabled={working}
              onClick={() => void perform({ type: 'saveHtml' })}
            >
              {t('intelligentUiSaveHtml')}
            </Button>
          )}
        </div>
      )}
      {status && (
        <p className={styles.description} role="status">
          {status}
        </p>
      )}
    </form>
  )
}
