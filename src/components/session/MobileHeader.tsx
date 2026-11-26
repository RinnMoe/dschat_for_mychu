import { MdArrowBack } from 'react-icons/md'
import { GlassLens } from '../../app/liquidGlass.js'
import { IconMenuOutline20, IconNewChatOutline20 } from '../base/icons.js'
import { useTranslate } from '../../i18n/index.js'
import { newChat } from '../../services/chat/store.js'
import { IconButton } from '../base/IconButton.js'
import { openMobileSider } from '../sider/mobileSiderState.js'
import { closeHostPage, hasHostBridge } from '../../mychu/bridge.js'
import { hostConfig } from '../../mychu/host.js'
import styles from './MobileHeader.module.css'

/** 移动端操作栏：返回居左，标题居中/自适应，新对话和菜单居右。 */
export const MobileHeader = ({
  title,
  showNewChat = false,
}: {
  title?: string
  showNewChat?: boolean
}) => {
  const t = useTranslate()
  const showBack = hostConfig().embedded === true && hostConfig().showBack === true
  const canBack = showBack && hasHostBridge()
  return (
    <div className={styles.header}>
      <div className={styles.left}>
        {canBack ? (
          <GlassLens>
            <IconButton
              size="xl"
              tone="primary"
              icon={<MdArrowBack size={20} />}
              aria-label={t('back')}
              onClick={() => void closeHostPage()}
            />
          </GlassLens>
        ) : null}
      </div>
      {title !== undefined ? <div className={styles.title}>{title}</div> : null}
      <div className={styles.right}>
        {showNewChat ? (
          <GlassLens>
            <IconButton
              size="xl"
              tone="primary"
              icon={<IconNewChatOutline20 />}
              aria-label={t('newChat')}
              onClick={newChat}
            />
          </GlassLens>
        ) : null}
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
    </div>
  )
}
