import clsx from 'clsx'
import { useRef } from 'react'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import { usesMyChuLayout } from '../../mychu/host.js'
import type { Session } from '../../services/chat/types.js'
import { ChatInput } from '../chatInput/ChatInput.js'
import { MessageList } from '../messages/MessageList.js'
import { MobileHeader } from './MobileHeader.js'
import { SessionStats } from './SessionStats.js'
import styles from './SessionView.module.css'

/** 会话页：操作栏、消息列表与吸底输入框。 */
export const SessionView = ({
  session,
  streaming,
  siderCollapsed,
}: {
  session: Session
  streaming: boolean
  siderCollapsed: boolean
}) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const composerRef = useRef<HTMLDivElement>(null)
  const myChuLayout = usesMyChuLayout()
  const title = myChuLayout ? session.title || undefined : session.title || t('untitledChat')
  const header = isMobile ? (
    <MobileHeader title={title} showNewChat />
  ) : (
    <div className={styles.header}>
      {title !== undefined && (
        <div className={clsx(styles.title, siderCollapsed && styles.withCollapsedSider)}>{title}</div>
      )}
    </div>
  )
  return (
    <div className={styles.view}>
      <MessageList
        session={session}
        streaming={streaming}
        composerRef={composerRef}
        header={myChuLayout ? header : <div className={styles.headerSurface}>{header}</div>}
        footer={
          <div className={styles.inputContainer}>
            <ChatInput sessionId={session.id} composerRef={composerRef} />
            <SessionStats session={session} />
          </div>
        }
      />
    </div>
  )
}
