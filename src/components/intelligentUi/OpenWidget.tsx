import { useEffect, useRef, useState, type SyntheticEvent } from 'react'
import { useTheme } from '../../app/theme.js'
import { materialColor } from '../../app/materialTheme.js'
import { useTranslate } from '../../i18n/index.js'
import {
  FRAME_CONNECT,
  type FrameEvent,
  type FrameTheme,
  type FrameUpdate,
} from '../../services/intelligentUi/frameMessages.js'
import { clampReportedHeight } from '../../services/intelligentUi/openPreview.js'
import { saveIntelligentUiHtml } from '../../services/intelligentUi/saveSurfaceHtml.js'
import { Button } from '../base/Button.js'
import { followupTextSchema } from '../../services/intelligentUi/nativeSchema.js'
import type { SubmitFollowup } from './Followup.js'
import { createWidgetProgram } from '../../services/intelligentUi/widgetProgram.js'
import {
  patchesSchema,
  widgetActionSchema,
  widgetLink,
  type OpenGenUIContent,
  type WidgetAction,
} from '../../services/intelligentUi/schema.js'
import styles from './IntelligentUi.module.css'

function readTheme(scheme: FrameTheme['scheme']): FrameTheme {
  return {
    surface: materialColor('surface-container-low'),
    container: materialColor('surface-container'),
    ink: materialColor('on-surface'),
    muted: materialColor('on-surface-variant'),
    line: materialColor('outline-variant'),
    outline: materialColor('outline'),
    accent: materialColor('primary'),
    onAccent: materialColor('on-primary'),
    accentContainer: materialColor('primary-container'),
    onAccentContainer: materialColor('on-primary-container'),
    error: materialColor('error'),
    fontSize: getComputedStyle(document.documentElement).fontSize,
    scheme,
  }
}

export function OpenWidget({
  content,
  title,
  summary,
  portableFrame,
  onFollowup,
}: {
  content: OpenGenUIContent
  title: string
  summary: string
  portableFrame?: string
  onFollowup?: SubmitFollowup
}) {
  const t = useTranslate()
  const theme = useTheme()
  const [port, setPort] = useState<MessagePort | null>(null)
  const [height, setHeight] = useState(0)
  const [hasContent, setHasContent] = useState(false)
  const [failed, setFailed] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)
  const [sendFailed, setSendFailed] = useState(false)
  const [outbound, setOutbound] = useState<Extract<FrameEvent, { type: 'outbound' }> | null>(null)
  const link = outbound?.kind === 'openLink' ? widgetLink(outbound.value) : null
  const followup =
    outbound?.kind === 'sendPrompt' ? followupTextSchema.safeParse(outbound.value).data : undefined
  const dispatch = useRef<((action: WidgetAction) => void) | null>(null)
  const { css, htmlComplete, jsFunctions, generating } = content
  const html = content.html.join('')

  function connect(event: SyntheticEvent<HTMLIFrameElement>) {
    const frame = event.currentTarget.contentWindow
    if (!frame) {
      return
    }
    const channel = new MessageChannel()
    channel.port1.onmessage = ({ data }: MessageEvent<FrameEvent>) => {
      if (data.type === 'height') {
        const next = clampReportedHeight(data.height)
        if (next !== null) {
          setHeight(next)
        }
      } else if (data.type === 'content') {
        setHasContent(!data.empty)
      } else if (data.type === 'outbound') {
        setOutbound(data)
        setSendFailed(false)
      } else if (data.type === 'action') {
        const action = widgetActionSchema.safeParse(data.action)
        if (action.success) {
          dispatch.current?.(action.data)
        }
      }
    }
    frame.postMessage(FRAME_CONNECT, '*', [channel.port2])
    setPort(channel.port1)
  }

  useEffect(() => {
    if (failed) {
      port?.close()
    }
    return () => port?.close()
  }, [port, failed])

  useEffect(() => {
    if (!hasContent && !generating) {
      const timer = window.setTimeout(() => setFailed(true), 3500)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [hasContent, generating])

  useEffect(() => {
    if (!port) {
      return undefined
    }
    const send = () => {
      const message: FrameUpdate = { type: 'theme', theme: readTheme(theme) }
      port.postMessage(message)
    }
    const frame = requestAnimationFrame(send)
    return () => cancelAnimationFrame(frame)
  }, [port, theme])

  useEffect(() => {
    if (port) {
      const message: FrameUpdate = {
        type: 'preview',
        html,
        css,
        complete: htmlComplete,
        waitsForScript: !!jsFunctions,
      }
      port.postMessage(message)
    }
  }, [port, html, css, htmlComplete, jsFunctions])

  useEffect(() => {
    if (!port || !htmlComplete || !jsFunctions || failed) {
      return undefined
    }
    const program = createWidgetProgram(
      { type: 'init', source: jsFunctions },
      (data) => {
        const result = patchesSchema.safeParse(data.type === 'patch' ? data.patches : null)
        if (result.success) {
          const update: FrameUpdate = { type: 'patch', patches: result.data }
          port.postMessage(update)
        } else {
          setFailed(true)
        }
      },
      () => setFailed(true)
    )
    dispatch.current = program?.dispatch ?? null
    return () => {
      dispatch.current = null
      program?.stop()
    }
  }, [port, htmlComplete, jsFunctions, failed])

  if (failed) {
    return <p className={styles.description}>{summary || t('intelligentUiUnavailable')}</p>
  }

  return (
    <>
      {!hasContent && (
        <p className={styles.description}>{summary || t('intelligentUiGenerating')}</p>
      )}
      <iframe
        className={styles.frame}
        src={portableFrame ? undefined : './intelligent-ui-frame.html'}
        srcDoc={portableFrame}
        title={title}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        style={{ height }}
        onLoad={connect}
      />
      {htmlComplete && (link || (followup && onFollowup)) && (
        <div className={styles.outbound}>
          <p className={styles.surfaceText} role="status">
            {link?.hostname ?? followup}
          </p>
          <div className={styles.actions}>
            {link ? (
              <a
                className={styles.outboundLink}
                href={link.href}
                rel="noopener noreferrer"
                target="_blank"
              >
                {t('intelligentUiOpenLink')}
              </a>
            ) : (
              <Button
                size="s"
                onClick={() => {
                  if (followup && onFollowup?.(followup)) {
                    setOutbound(null)
                  } else {
                    setSendFailed(true)
                  }
                }}
              >
                {t('send')}
              </Button>
            )}
            <Button
              size="s"
              variant="outlined"
              onClick={() => {
                setOutbound(null)
                setSendFailed(false)
              }}
            >
              {t('cancel')}
            </Button>
          </div>
          {sendFailed && <p role="status">{t('intelligentUiSendFailed')}</p>}
        </div>
      )}
      {!portableFrame && htmlComplete && hasContent && (
        <div className={styles.utilityBar}>
          <Button
            size="s"
            variant="outlined"
            className={styles.textAction}
            onClick={() => {
              setExportFailed(false)
              void saveIntelligentUiHtml(title, summary, content).catch(() => setExportFailed(true))
            }}
          >
            {t('intelligentUiSaveHtml')}
          </Button>
        </div>
      )}
      {exportFailed && (
        <p className={styles.description} role="status">
          {t('intelligentUiExportFailed')}
        </p>
      )}
    </>
  )
}
