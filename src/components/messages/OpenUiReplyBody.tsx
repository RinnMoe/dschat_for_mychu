import { Component, lazy, Suspense, type ReactNode, type Ref } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { splitOpenUiReply } from '../../services/openui/replyParts.js'
import type { Source } from '../../services/chat/view.js'
import { Markdown } from '../markdown/Markdown.js'

const OpenUiRegion = lazy(() =>
  import('./OpenUiRegion.js').then(({ OpenUiRegion }) => ({
    default: OpenUiRegion,
  }))
)

class RegionBoundary extends Component<{ fallback: ReactNode; children: ReactNode }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export const OpenUiReplyBody = ({
  sessionId,
  messageId,
  markdown,
  streaming,
  sources,
  savedState,
  bodyRef,
  citationIndexes,
}: {
  sessionId: string
  messageId: string
  markdown: string
  streaming: boolean
  sources: Source[]
  savedState?: Record<number, Record<string, unknown>>
  bodyRef?: Ref<HTMLDivElement>
  citationIndexes?: number[]
}) => {
  const t = useTranslate()
  const parts = splitOpenUiReply(markdown)
  return (
    <div className="ds-assistant-message-main-content" ref={bodyRef}>
      {parts.map((part, index) => {
        const key = messageId + '-' + part.offset
        if (part.type === 'markdown') {
          return (
            part.text.trim() && (
              <Markdown
                key={key}
                content={part.text}
                loading={streaming && index === parts.length - 1}
                cacheKey={key}
                disableLink={false}
                sources={sources}
              />
            )
          )
        }
        if (part.tooLarge || (!streaming && !part.closed)) {
          return (
            <p key={key} role="status">
              {t('openUiUnavailable')}
            </p>
          )
        }
        const loading = <p role="status">{t('openUiGenerating')}</p>
        return (
          <RegionBoundary key={key} fallback={<p role="status">{t('openUiUnavailable')}</p>}>
            <Suspense fallback={loading}>
              {part.program ? (
                <OpenUiRegion
                  sessionId={sessionId}
                  messageId={messageId}
                  offset={part.offset}
                  program={part.program}
                  streaming={streaming}
                  savedState={savedState?.[part.offset]}
                />
              ) : (
                loading
              )}
            </Suspense>
          </RegionBoundary>
        )
      })}
      {citationIndexes?.length ? (
        <Markdown
          content={citationIndexes.map((index) => `[citation:${index}]`).join(' ')}
          loading={false}
          cacheKey={`${messageId}-openui-sources`}
          disableLink={false}
          sources={sources}
        />
      ) : null}
    </div>
  )
}
