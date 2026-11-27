import { useRef } from 'react'
import { useIsMobile } from '../../app/viewport.js'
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
}: {
  session: Session
  streaming: boolean
}) => {
  const isMobile = useIsMobile()
  const composerRef = useRef<HTMLDivElement>(null)
  const myChuLayout = usesMyChuLayout()
  const header = isMobile ? <MobileHeader showNewChat /> : <div className={styles.header} />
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
