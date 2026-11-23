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

/** 会话页：标题栏（移动端为顶栏）+ 消息列表，输入框吸底 */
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
  const title = session.title || t('untitledChat')
  const floatingHeader = isMobile && usesMyChuLayout()
  const header = isMobile ? (
    <MobileHeader title={title} />
  ) : (
    <div className={styles.header}>
      <div className={clsx(styles.title, siderCollapsed && styles.withCollapsedSider)}>{title}</div>
    </div>
  )
  return (
    <div className={styles.view}>
      <MessageList
        session={session}
        streaming={streaming}
        composerRef={composerRef}
        header={floatingHeader ? header : <div className={styles.headerSurface}>{header}</div>}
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
