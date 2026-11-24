import { ThemeProvider, type Theme } from '@openuidev/intelligent-ui-library'
import { BuiltinActionType, Renderer, type ActionEvent } from '@openuidev/react-lang'
import { useRef, useState } from 'react'
import { useTheme } from '../../app/theme.js'
import { useTranslate } from '../../i18n/index.js'
import {
  OpenUiDarkMode,
  hasOpenUiPreview,
  openUiIssue,
  replyLibrary,
} from '../../services/openui/library.js'
import { observeOpenUiPreview } from '../../services/openui/reliability.js'
import { formatOpenUiFollowup, openUiFieldLabels } from '../../services/openui/followup.js'
import { saveOpenUiState, sendOpenUiFollowup, useChatStore } from '../../services/chat/store.js'
import { showToast } from '../base/toastState.js'
import styles from './OpenUiRegion.module.css'

const primary = 'var(--md-sys-color-primary)'
const onPrimary = 'var(--md-sys-color-on-primary)'
const hover = `color-mix(in srgb, ${primary}, ${onPrimary} 8%)`
const pressed = `color-mix(in srgb, ${primary}, ${onPrimary} 12%)`

const theme: Theme = {
  foreground: 'var(--md-sys-color-surface)',
  popoverBackground: 'var(--md-sys-color-surface-container-high)',
  textNeutralPrimary: 'var(--md-sys-color-on-surface)',
  textNeutralSecondary: 'var(--md-sys-color-on-surface-variant)',
  textNeutralLink: primary,
  textAccentPrimary: onPrimary,
  interactiveAccentDefault: primary,
  interactiveAccentHover: hover,
  interactiveAccentPressed: pressed,
  borderInteractiveSelected: primary,
  intelligentFont: 'var(--dsw-font-family)',
  intelligentCanvas: 'var(--dsw-alias-bg-base)',
  intelligentSurface: 'var(--dsw-alias-bg-layer-2)',
  intelligentInk: 'var(--dsw-alias-label-primary)',
  intelligentMuted: 'var(--dsw-alias-label-secondary)',
  intelligentBorder: 'var(--dsw-alias-border-l2)',
  intelligentFocus: primary,
  intelligentRangeTrack: 'var(--md-sys-color-secondary-container)',
  intelligentRangeThumb: primary,
  intelligentChart1: primary,
}

const darkTheme: Theme = {
  ...theme,
  intelligentSurface: 'var(--md-sys-color-surface-container)',
  intelligentSurfaceStrong: 'var(--md-sys-color-surface-container-high)',
  intelligentBorder: 'var(--md-sys-color-outline-variant)',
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
  const [error, setError] = useState<'partial' | 'failed' | null>(null)
  const [link, setLink] = useState<URL | null>(null)
  const [initialState] = useState(savedState)
  const fieldLabels = useRef(new Map<string, string>())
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
      const formState = event.formName
        ? (event.formState?.[event.formName] ?? event.formState)
        : event.formState
      const prompt = formatOpenUiFollowup(followup, formState, fieldLabels.current, {
        yes: t('openUiValueYes'),
        no: t('openUiValueNo'),
        separator: t('openUiValueSeparator'),
        join: t('openUiValueJoin'),
      })
      if (prompt.length > 8000 || !sendOpenUiFollowup(sessionId, prompt)) {
        showToast(t('openUiActionFailed'))
      }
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

  if (error === 'failed' && !streaming) {
    return fallback
  }
  return (
    <>
      <div
        className={styles.region}
        aria-busy={streaming}
        ref={(element) => {
          if (element) {
            element.inert = streaming || error === 'partial'
          }
        }}
      >
        <ThemeProvider mode={mode} lightTheme={theme} darkTheme={darkTheme}>
          <OpenUiDarkMode.Provider value={mode === 'dark'}>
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
                const hasPreview = !!result && hasOpenUiPreview(result)
                if (hasPreview) {
                  observeOpenUiPreview(messageId)
                }
                if (!streaming) {
                  const issue = openUiIssue(result)
                  fieldLabels.current = openUiFieldLabels(result?.root ?? null)
                  setError(issue ? (hasPreview && issue !== 'tool' ? 'partial' : 'failed') : null)
                }
              }}
            />
          </OpenUiDarkMode.Provider>
        </ThemeProvider>
      </div>
      {!streaming && error === 'partial' ? (
        <p role="status" className={styles.notice}>
          {t('openUiPartial')}
        </p>
      ) : null}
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
