import { useState } from 'react'
import {
  IconArrowLeftOutline20,
  IconMenuOutline20,
  IconNewChatOutline20,
  IconSearchOutline16,
  IconSettingsOutline16,
} from '../base/icons.js'
import { useTranslate } from '../../i18n/index.js'
import { newChat } from '../../services/chat/store.js'
import { IconButton } from '../base/IconButton.js'
import { openMobileSider } from '../sider/mobileSiderState.js'
import { closeHostPage, hasHostBridge } from '../../mychu/bridge.js'
import { hostConfig } from '../../mychu/host.js'
import { openApiSettings } from '../settings/settingsDialogState.js'
import { ConversationSearchDialog } from '../search/ConversationSearchDialog.js'
import styles from './MobileHeader.module.css'

/** 移动端顶栏：返回在左，菜单在右打开侧边栏；会话页显示标题与开启新对话 */
export const MobileHeader = ({ title }: { title?: string }) => {
  const t = useTranslate()
  const [searchOpen, setSearchOpen] = useState(false)
  const showBack = hostConfig().embedded === true && hostConfig().showBack === true
  return (
    <>
    <div className={styles.header}>
      {showBack && hasHostBridge() ? (
        <IconButton
          size="xl"
          tone="primary"
          icon={<IconArrowLeftOutline20 />}
          aria-label="返回"
          onClick={() => void closeHostPage()}
        />
      ) : null}
      <div className={styles.title}>{title}</div>
      {title === undefined ? null : (
        <IconButton
          size="xl"
          tone="primary"
          icon={<IconNewChatOutline20 />}
          aria-label={t('newChat')}
          onClick={newChat}
        />
      )}
      <IconButton
        size="xl"
        tone="primary"
        icon={<IconSearchOutline16 />}
        tooltip={t('searchConversations')}
        tooltipPlacement="bottom"
        onClick={() => setSearchOpen(true)}
      />
      <IconButton
        size="xl"
        tone="primary"
        icon={<IconSettingsOutline16 />}
        tooltip={t('settings')}
        tooltipPlacement="bottom"
        onClick={openApiSettings}
      />
      <IconButton
        size="xl"
        tone="primary"
        icon={<IconMenuOutline20 />}
        aria-label={t('expandSiderbarButton')}
        onClick={openMobileSider}
      />
    </div>
    {searchOpen ? <ConversationSearchDialog onClose={() => setSearchOpen(false)} /> : null}
    </>
  )
}
