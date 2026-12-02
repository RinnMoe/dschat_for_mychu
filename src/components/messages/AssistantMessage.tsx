import { useTranslate } from '../../i18n/index.js'
import clsx from 'clsx'
import { Fragment, memo, useRef } from 'react'
import { IconRefreshOutline16, IconWarningOutline16 } from '../base/icons.js'
import { describeReply } from '../../services/chat/describe.js'
import { canContinueReply } from '../../services/chat/reply.js'
import { continueReply, regenerateReply } from '../../services/chat/store.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import type { AssistantMessage as AssistantMessageType } from '../../services/chat/types.js'
import {
  isOpenUiDocument,
  normalizeOpenUiDocument,
  proseFromOpenUiReply,
  splitOpenUiReply,
  type ReplyPart,
} from '../../services/openui/replyParts.js'
import type { Source, TimelineSegment } from '../../services/chat/view.js'
import { openApiSettings } from '../settings/settingsDialogState.js'
import { IconButton } from '../base/IconButton.js'
import { Button } from '../base/Button.js'
import { Markdown } from '../markdown/Markdown.js'
import { SiteThumbnails } from '../search/SiteLogo.js'
import { toggleSearchPanel, useSearchPanel } from '../search/searchPanelState.js'
import { ReadAloudButton } from './ReadAloudButton.js'
import { CopyButton } from './CopyButton.js'
import {
  ClientToolRow,
  OpenUiErrorNotice,
  OpenUiThinkingBar,
  ServerToolSegment,
  ThinkingStepBar,
} from './ReplyArea.js'
import { useReplyView } from './useReplyView.js'
import { OpenUiReplyBody } from './OpenUiReplyBody.js'
import {
  BranchSwitcher,
  type MessageVersions,
  type SelectMessageVersion,
} from './BranchSwitcher.js'
import styles from './AssistantMessage.module.css'

const TOP_UP_URL = 'https://platform.deepseek.com/top_up'

const MAYBE_OPENUI_PREFIX_RE =
  /^r(?:o(?:o(?:t(?:\s*(?:=\s*(?:[A-Z]\w*(?:\s*\()?)?)?)?)?)?)?$/i

const TextSegmentBody = ({
  sessionId,
  message,
  segment,
  sources,
  streaming,
  documentBody,
}: {
  sessionId: string
  message: AssistantMessageType
  segment: Extract<TimelineSegment, { type: 'text' }>
  sources: Source[]
  streaming: boolean
  documentBody: React.RefObject<HTMLDivElement>
}) => {
  const rawDocument = message.openUiFormat === 'raw-document'
  const trimmedStart = segment.text.trimStart()
  const isFinalRawDoc = Boolean(
    message.openUi && rawDocument && segment.isFinal && isOpenUiDocument(trimmedStart)
  )
  const unwrappedDoc =
    message.openUi && !isFinalRawDoc && segment.isFinal
      ? normalizeOpenUiDocument(segment.text)
      : undefined
  const holdingOpenUiPrefix = Boolean(
    message.openUi &&
      rawDocument &&
      segment.isFinal &&
      streaming &&
      trimmedStart.length > 0 &&
      trimmedStart.length <= 16 &&
      MAYBE_OPENUI_PREFIX_RE.test(trimmedStart)
  )
  if (holdingOpenUiPrefix) {
    return null
  }
  const renderDocument = isFinalRawDoc || unwrappedDoc !== undefined
  let parts: ReplyPart[] | null = null
  if (renderDocument) {
    parts = [
      {
        type: 'openui',
        offset: 0,
        program: unwrappedDoc ?? segment.text,
        closed: true,
        tooLarge: false,
      },
    ]
  } else if (message.openUi) {
    const rawParts = splitOpenUiReply(segment.text)
    const recoveredDocument = rawParts.some((part) => part.type === 'openui' && part.recovered)
    const hasOpenUi = rawParts.some((part) => part.type === 'openui')
    if (hasOpenUi) {
      parts =
        !recoveredDocument && segment.markdown !== segment.text
          ? splitOpenUiReply(segment.markdown)
          : rawParts
    }
  }
  if (parts) {
    return (
      <OpenUiReplyBody
        sessionId={sessionId}
        messageId={message.id}
        parts={parts}
        bodyRef={segment.isFinal ? documentBody : undefined}
        citationIndexes={segment.isFinal ? segment.citationIndexes : undefined}
        streaming={streaming && segment.isFinal}
        sources={sources}
        savedState={message.openUiState}
      />
    )
  }
  return (
    <Markdown
      className="ds-assistant-message-main-content"
      content={segment.markdown}
      loading={streaming && segment.isFinal}
      cacheKey={`${message.id}-${segment.key}`}
      disableLink={false}
      sources={sources}
    />
  )
}

export const AssistantMessage = memo(function AssistantMessage({
  sessionId,
  message,
  isLast,
  streaming,
  busy,
  versions,
  onSelectVersion,
}: {
  sessionId: string
  message: AssistantMessageType
  isLast: boolean
  streaming: boolean
  busy: boolean
  versions: MessageVersions
  onSelectVersion: SelectMessageVersion
}) {
  const t = useTranslate()
  const documentBody = useRef<HTMLDivElement>(null)
  const view = useReplyView(message, streaming)
  const panelEntry = useSearchPanel((state) => state.entry)
  const notice = streaming ? null : describeReply(message)
  // 安全拒绝：已下发的思考与正文按协议丢弃，只显示模板答复。
  const refused = message.stopReason === 'refusal'
  const textSegments = refused
    ? []
    : view.segments.filter(
        (segment): segment is Extract<TimelineSegment, { type: 'text' }> => segment.type === 'text'
      )
  const hasOpenUiDocument = Boolean(
    message.openUi &&
      textSegments.some(
        (segment) =>
          (message.openUiFormat === 'raw-document' &&
            segment.isFinal &&
            isOpenUiDocument(segment.text.trimStart())) ||
          normalizeOpenUiDocument(segment.text) !== undefined ||
          splitOpenUiReply(segment.text).some((part) => part.type === 'openui' && part.recovered)
      )
  )
  const proseSegments = textSegments
    .map((segment) =>
      message.openUi ? proseFromOpenUiReply(splitOpenUiReply(segment.text)) : segment.text
    )
    .filter(Boolean)
  const responseText = [...proseSegments, notice?.presentation === 'response' ? notice.text : null]
    .filter(Boolean)
    .join('\n\n')
  const renderedText = hasOpenUiDocument
    ? () => {
        const rendered = documentBody.current?.innerText.trim() ?? ''
        return [...proseSegments.slice(0, -1), rendered || proseSegments.at(-1) || notice?.text || '']
          .filter(Boolean)
          .join('\n\n')
      }
    : undefined
  const copyText = renderedText ?? (responseText || notice?.text)
  const readText = renderedText ?? responseText
  const waiting = streaming && view.segments.length === 0 && !message.thinking
  const summaryEntry = `${message.id}-summary`
  return (
    <div className={styles.message}>
      {refused
        ? null
        : view.segments.map((segment, index) => {
            switch (segment.type) {
              case 'thinking':
                return (
                  <ThinkingStepBar
                    key={segment.key}
                    messageId={message.id}
                    stepKey={segment.key}
                    blocks={segment.blocks}
                    streaming={streaming}
                    active={segment.active}
                  />
                )
              case 'client_tool':
                return <ClientToolRow key={segment.key} step={segment} />
              case 'openui_widget': {
                if (segment.phase === 'error') {
                  return <OpenUiErrorNotice key={segment.key} />
                }
                const readyToStreamUi =
                  segment.program.trim() !== '' &&
                  (segment.phase === 'done' || isOpenUiDocument(segment.program))
                if (segment.phase === 'thinking' || !readyToStreamUi) {
                  return <OpenUiThinkingBar key={segment.key} />
                }
                const generatingUi = streaming && segment.phase === 'streaming'
                return (
                  <Fragment key={segment.key}>
                    {generatingUi ? <OpenUiThinkingBar label={t('openUiGenerating')} /> : null}
                    <OpenUiReplyBody
                      sessionId={sessionId}
                      messageId={message.id}
                      parts={[
                        {
                          type: 'openui',
                          offset: 1000 + segment.blockIndex,
                          program: segment.program,
                          closed: true,
                          tooLarge: false,
                        },
                      ]}
                      streaming={generatingUi}
                      sources={view.sources}
                      savedState={message.openUiState}
                    />
                  </Fragment>
                )
              }
              case 'search':
              case 'open':
              case 'find':
              case 'read_link':
                return (
                  <ServerToolSegment
                    key={segment.type === 'search' ? segment.key : `${segment.type}-${index}`}
                    step={segment}
                    message={message}
                    sources={view.sources}
                    streaming={streaming}
                  />
                )
              case 'text':
                return (
                  <TextSegmentBody
                    key={segment.key}
                    sessionId={sessionId}
                    message={message}
                    segment={segment}
                    sources={view.sources}
                    streaming={streaming}
                    documentBody={documentBody}
                  />
                )
            }
          })}
      {!refused && streaming && view.segments.length === 0 && message.thinking ? (
        <ThinkingStepBar
          messageId={message.id}
          stepKey="pending"
          blocks={[{ type: 'thinking', thinking: '', startedAt: message.startedAt }]}
          streaming
          active
        />
      ) : null}
      {waiting ? (
        <div className={styles.waiting} role="status">
          <span className="mychu-shimmer-text">{t('messageGenerating')}</span>
        </div>
      ) : null}
      {notice?.presentation === 'response' ? (
        <Markdown
          className="ds-assistant-message-main-content"
          content={notice.text}
          loading={false}
          cacheKey={`${message.id}-template`}
          disableLink={false}
        />
      ) : notice ? (
        <div className={styles.notice}>
          <IconWarningOutline16 />
          <span>
            {notice.text}
            {notice.action === 'apiKey' ? (
              <>
                {' '}
                <button type="button" className={styles.noticeAction} onClick={openApiSettings}>
                  {t('changeApiKey')}
                </button>
              </>
            ) : null}
            {notice.action === 'topUp' ? (
              <>
                {' '}
                <a
                  className={styles.noticeAction}
                  href={TOP_UP_URL}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('topUp')}
                </a>
              </>
            ) : null}
          </span>
        </div>
      ) : null}
      {!streaming && !refused && view.searchResults.length > 0 ? (
        <div
          className={clsx(styles.summary, panelEntry === summaryEntry && styles.summaryActive)}
          onClick={() => toggleSearchPanel(summaryEntry, view.searchResults)}
        >
          <SiteThumbnails sources={view.searchResults} />
          <span>
            {t(
              view.searchResults.length === 1 ? 'messageSearchSummary' : 'messageSearchSummaries',
              { count: view.searchResults.length }
            )}
          </span>
        </div>
      ) : null}
      {streaming ? null : (
        <div className={styles.bottom}>
          <BranchSwitcher versions={versions} disabled={busy} onSelect={onSelectVersion} />
          <div className={clsx(styles.actions, isLast && styles.alwaysShow)}>
            {copyText ? <CopyButton text={copyText} /> : null}
            {readText && !refused ? (
              <ReadAloudButton messageId={message.id} text={readText} />
            ) : null}
            <IconButton
              icon={<IconRefreshOutline16 />}
              tooltip={t('regenerate')}
              tooltipPlacement="bottom"
              disabled={busy || refused}
              onClick={() => {
                stopReadAloud()
                regenerateReply(sessionId, message.id)
              }}
            />
          </div>
          {isLast && canContinueReply(message) ? (
            <Button
              variant="outlined"
              size="s"
              className={styles.continueButton}
              disabled={busy}
              onClick={() => {
                stopReadAloud()
                continueReply(sessionId, message.id)
              }}
            >
              {t('continueGenerating')}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  )
})
