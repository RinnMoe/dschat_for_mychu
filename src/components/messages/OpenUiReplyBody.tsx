import { lazy, Suspense, type Ref } from 'react'
import type { ReplyPart } from '../../services/openui/replyParts.js'
import type { Source } from '../../services/chat/view.js'
import { Markdown } from '../markdown/Markdown.js'

const OpenUiRegion = lazy(() =>
  import('./OpenUiRegion.js').then(({ OpenUiRegion }) => ({
    default: OpenUiRegion,
  }))
)

export const OpenUiReplyBody = ({
  sessionId,
  messageId,
  parts,
  streaming,
  sources,
  savedState,
  bodyRef,
  citationIndexes,
}: {
  sessionId: string
  messageId: string
  parts: ReplyPart[]
  streaming: boolean
  sources: Source[]
  savedState?: Record<number, Record<string, unknown>>
  bodyRef?: Ref<HTMLDivElement>
  citationIndexes?: number[]
}) => {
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
        if (!part.program || part.tooLarge || (!streaming && !part.closed)) {
          return null
        }
        return (
          <Suspense key={key} fallback={null}>
            <OpenUiRegion
              sessionId={sessionId}
              messageId={messageId}
              offset={part.offset}
              program={part.program}
              streaming={streaming}
              savedState={savedState?.[part.offset]}
            />
          </Suspense>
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
