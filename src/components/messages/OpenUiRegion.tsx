import { ThemeProvider, type Theme } from '@openuidev/intelligent-ui-library'
import { BuiltinActionType, Renderer, type ActionEvent } from '@openuidev/react-lang'
import { useState } from 'react'
import { useTheme } from '../../app/theme.js'
import { useTranslate } from '../../i18n/index.js'
import { replyLibrary } from '../../services/openui/library.js'
import { getDraft, setDraftText } from '../../services/chat/drafts.js'
import { saveOpenUiState, useChatStore } from '../../services/chat/store.js'
import { showToast } from '../base/toastState.js'
import styles from './OpenUiRegion.module.css'

const theme: Theme = {
  intelligentFont: 'var(--dsw-font-family)',
  intelligentCanvas: 'var(--dsw-alias-bg-base)',
  intelligentSurface: 'var(--dsw-alias-bg-layer-2)',
  intelligentInk: 'var(--dsw-alias-label-primary)',
  intelligentMuted: 'var(--dsw-alias-label-secondary)',
  intelligentBorder: 'var(--dsw-alias-border-l2)',
  intelligentFocus: 'var(--dsw-alias-brand-primary)',
  intelligentRangeThumb: 'var(--dsw-alias-brand-primary)',
  intelligentChart1: 'var(--dsw-alias-brand-primary)',
}

const readLink = (value: unknown) => {
  if (typeof value !== 'string') {
    return null
  }
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url : null
  } catch {
    return null
  }
}

export function OpenUiRegion({
  sessionId,
  messageId,
  offset,
  program,
  streaming,
  savedState,
}: {
  sessionId: string
  messageId: string
  offset: number
  program: string
  streaming: boolean
  savedState?: Record<string, unknown>
}) {
  const t = useTranslate()
  const mode = useTheme()
  const [error, setError] = useState(false)
  const [link, setLink] = useState<URL | null>(null)
  const [initialState] = useState(savedState)
  const fallback = (
    <p role="status" className={styles.notice}>
      {t('openUiUnavailable')}
    </p>
  )

  const act = (event: ActionEvent) => {
    if (streaming || error || useChatStore.getState().activeId !== sessionId) {
      return
    }
    if (event.type === BuiltinActionType.ContinueConversation) {
      const followup = event.humanFriendlyMessage.trim()
      if (!followup) {
        return
      }
      const values = JSON.stringify(event.formState ?? {})
      const prompt = values === '{}' ? followup : followup + '\n\n' + values
      if (prompt.length > 8000) {
        showToast(t('openUiActionFailed'))
        return
      }
      setDraftText(sessionId, [getDraft(sessionId).text, prompt].filter(Boolean).join('\n\n'))
      showToast(t('openUiDraftReady'))
    } else if (event.type === BuiltinActionType.OpenUrl) {
      setLink(readLink(event.params.url))
    } else if (event.type === 'CopyToClipboard' && typeof event.params.text === 'string') {
      if (!navigator.clipboard) {
        showToast(t('openUiActionFailed'))
        return
      }
      void navigator.clipboard.writeText(event.params.text).then(
        () => showToast(t('openUiCopied')),
        () => showToast(t('openUiActionFailed'))
      )
    }
  }

  if (error && !streaming) {
    return fallback
  }
  return (
    <>
      <div
        className={styles.region}
        aria-busy={streaming}
        ref={(element) => {
          if (element) {
            element.inert = streaming
          }
        }}
      >
        <ThemeProvider mode={mode} lightTheme={theme} darkTheme={theme}>
          <Renderer
            library={replyLibrary}
            response={program}
            isStreaming={streaming}
            initialState={initialState}
            onStateUpdate={(state) => {
              if (!streaming && !error) {
                saveOpenUiState(sessionId, messageId, offset, state)
              }
            }}
            onAction={act}
            onParseResult={(result) => {
              if (!streaming && result) {
                setError(
                  (!result.root && !result.rootExpression) ||
                    result.meta.incomplete ||
                    result.meta.errors.some((entry) => entry.severity !== 'warning') ||
                    result.queryStatements.length > 0 ||
                    result.mutationStatements.length > 0
                )
              }
            }}
          />
        </ThemeProvider>
      </div>
      {link && (
        <div className={styles.link}>
          <a href={link.href} target="_blank" rel="noreferrer">
            {t('openUiOpenLink', { host: link.hostname })}
          </a>
          <button type="button" onClick={() => setLink(null)}>
            {t('cancel')}
          </button>
        </div>
      )}
    </>
  )
}
