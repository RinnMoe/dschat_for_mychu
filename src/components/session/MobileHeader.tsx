import { glassLensProps } from '../../app/liquidGlass.js'
import { IconArrowLeftOutline20, IconMenuOutline20, IconNewChatOutline20 } from '../base/icons.js'
import { useTranslate } from '../../i18n/index.js'
import { newChat } from '../../services/chat/store.js'
import { IconButton } from '../base/IconButton.js'
import { openMobileSider } from '../sider/mobileSiderState.js'
import { closeHostPage, hasHostBridge } from '../../mychu/bridge.js'
import { hostConfig, usesMyChuLayout } from '../../mychu/host.js'
import styles from './MobileHeader.module.css'

/** 移动端操作栏：返回居左，新对话和菜单居右。独立网页布局显示会话标题。 */
export const MobileHeader = ({ title }: { title?: string }) => {
  const t = useTranslate()
  const showBack = hostConfig().embedded === true && hostConfig().showBack === true
  return (
    <div className={styles.header}>
      {showBack && hasHostBridge() ? (
        <IconButton
          size="xl"
          tone="primary"
          className={styles.backButton}
          {...glassLensProps}
          icon={<IconArrowLeftOutline20 />}
          aria-label="返回"
          onClick={() => void closeHostPage()}
        />
      ) : null}
      {!usesMyChuLayout() && title !== undefined && <div className={styles.title}>{title}</div>}
      {title === undefined ? null : (
        <IconButton
          size="xl"
          tone="primary"
          {...glassLensProps}
          icon={<IconNewChatOutline20 />}
          aria-label={t('newChat')}
          onClick={newChat}
        />
      )}
      <IconButton
        size="xl"
        tone="primary"
        {...glassLensProps}
        icon={<IconMenuOutline20 />}
        aria-label={t('expandSiderbarButton')}
        onClick={openMobileSider}
      />
    </div>
  )
}
