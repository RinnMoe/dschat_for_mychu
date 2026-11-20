import type { ReplyContent as Content, Source } from '../../services/chat/view.js'
import type { SubmitFollowup } from '../intelligentUi/Followup.js'
import { IntelligentUi } from '../intelligentUi/IntelligentUi.js'
import { Markdown } from '../markdown/Markdown.js'

export function ReplyContent({
  content,
  streaming,
  cacheKey,
  sources,
  className,
  onFollowup,
}: {
  content: Content
  streaming: boolean
  cacheKey: string
  sources: Source[]
  className?: string
  onFollowup?: SubmitFollowup
}) {
  return content.parts.map((part, index) => {
    const key = cacheKey + '-' + part.key
    return part.type === 'activity' ? (
      <IntelligentUi key={key} activity={part.activity} onFollowup={onFollowup} />
    ) : (
      <Markdown
        key={key}
        className={className}
        content={part.markdown}
        loading={streaming && index === content.parts.length - 1}
        cacheKey={key}
        disableLink={false}
        sources={sources}
      />
    )
  })
}
