import { GlassLens } from '../../app/liquidGlass.js'
import { IconArrowLeftOutline20, IconMenuOutline20, IconNewChatOutline20 } from '../base/icons.js'
import { useTranslate } from '../../i18n/index.js'
import { newChat } from '../../services/chat/store.js'
import { IconButton } from '../base/IconButton.js'
import { openMobileSider } from '../sider/mobileSiderState.js'
import { closeHostPage, hasHostBridge } from '../../mychu/bridge.js'
import { hostConfig } from '../../mychu/host.js'
import styles from './MobileHeader.module.css'

/** 移动端操作栏：返回居左，新对话和菜单居右。 */
export const MobileHeader = ({
  title,
  showNewChat = false,
}: {
  title?: string
  showNewChat?: boolean
}) => {
  const t = useTranslate()
  const showBack = hostConfig().embedded === true && hostConfig().showBack === true
  return (
    <div className={styles.header}>
      {showBack && hasHostBridge() ? (
        <GlassLens className={styles.backButton}>
          <IconButton
            size="xl"
            tone="primary"
            icon={<IconArrowLeftOutline20 />}
            aria-label="返回"
            onClick={() => void closeHostPage()}
          />
        </GlassLens>
      ) : null}
      {title !== undefined && <div className={styles.title}>{title}</div>}
      {showNewChat && (
        <GlassLens>
          <IconButton
            size="xl"
            tone="primary"
            icon={<IconNewChatOutline20 />}
            aria-label={t('newChat')}
            onClick={newChat}
          />
        </GlassLens>
      )}
      <GlassLens>
        <IconButton
          size="xl"
          tone="primary"
          icon={<IconMenuOutline20 />}
          aria-label={t('expandSiderbarButton')}
          onClick={openMobileSider}
        />
      </GlassLens>
    </div>
  )
}
