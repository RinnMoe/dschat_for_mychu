import clsx from 'clsx'
import { memo, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  IconEditOutline16,
  IconEllipsisOutline16,
  IconRefreshOutline16,
  IconTrashOutline16,
} from '../base/icons.js'
import { refreshSessionTitle, renameSession, selectSession } from '../../services/chat/store.js'
import type { SessionSummary } from '../../services/chat/types.js'
import { IconButton } from '../base/IconButton.js'
import { Menu } from '../base/Menu.js'
import { showToast } from '../base/toastState.js'
import { useSettings } from '../../services/settings.js'
import { closeMobileSider } from './mobileSiderState.js'
import styles from './SessionItem.module.css'

export const SessionItem = memo(function SessionItem({
  session,
  active,
  onDelete,
}: {
  session: SessionSummary
  active: boolean
  onDelete: () => void
}) {
  const t = useTranslate()
  const [editing, setEditing] = useState<string | null>(null)
  const conversationTitles = useSettings((state) => state.conversationTitles)
  const displayTitle = session.title || t('untitledChat')

  if (editing !== null) {
    const finish = (title: string, confirmed = false) => {
      setEditing(null)
      if (title.trim() && (title.trim() !== editing || (confirmed && session.title))) {
        renameSession(session.id, title.trim())
      }
    }
    return (
      <input
        className={styles.renameInput}
        defaultValue={editing}
        autoFocus
        onFocus={(event) => event.target.select()}
        onBlur={(event) => finish(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            finish(event.currentTarget.value, true)
          } else if (event.key === 'Escape') {
            setEditing(null)
          }
        }}
      />
    )
  }

  return (
    <div
      className={clsx(styles.item, active && styles.active)}
      onClick={() => {
        selectSession(session.id)
        closeMobileSider()
      }}
    >
      <div className={styles.title}>{displayTitle}</div>
      <div className={styles.action} onClick={(event) => event.stopPropagation()}>
        <Menu
          options={[
            {
              key: 'rename',
              label: t('sessionItemMenuRenameOption'),
              icon: <IconEditOutline16 />,
              onSelect: () => setEditing(displayTitle),
            },
            ...(conversationTitles
              ? [
                  {
                    key: 'refresh-title',
                    label: t('sessionItemMenuRefreshTitle'),
                    icon: <IconRefreshOutline16 />,
                    onSelect: () => {
                      void refreshSessionTitle(session.id).then((result) => {
                        if (result === 'failed') {
                          showToast({ key: 'sessionTitleRefreshFailed', type: 'error' })
                        }
                      })
                    },
                  },
                ]
              : []),
            {
              key: 'delete',
              label: t('delete'),
              icon: <IconTrashOutline16 />,
              danger: true,
              onSelect: onDelete,
            },
          ]}
        >
          {({ open, toggle, menuId }) => (
            <IconButton
              icon={<IconEllipsisOutline16 />}
              aria-label={t('more')}
              aria-haspopup="menu"
              aria-expanded={open}
              aria-controls={open ? menuId : undefined}
              onClick={toggle}
            />
          )}
        </Menu>
      </div>
    </div>
  )
})
