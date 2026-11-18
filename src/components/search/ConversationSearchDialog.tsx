import { useEffect, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { selectSession } from '../../services/chat/store.js'
import { closeMobileSider } from '../sider/mobileSiderState.js'
import {
  resetConversationSearch,
  searchConversations,
  type ConversationSearchHit,
} from '../../services/chat/conversationSearch.js'
import { Modal } from '../base/Modal.js'
import { IconSearchOutline16 } from '../base/icons.js'
import styles from './ConversationSearchDialog.module.css'

/** 轻量会话搜索：Fuse.js 负责模糊匹配，面板只做输入防抖和结果展示。 */
export const ConversationSearchDialog = ({ onClose }: { onClose: () => void }) => {
  const t = useTranslate()
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<ConversationSearchHit[]>([])
  const [loading, setLoading] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    resetConversationSearch()
    return () => clearTimeout(timer.current)
  }, [])

  useEffect(() => {
    clearTimeout(timer.current)
    if (!query.trim()) {
      setHits([])
      setLoading(false)
      return
    }
    setLoading(true)
    timer.current = setTimeout(() => {
      void searchConversations(query)
        .then(setHits)
        .finally(() => setLoading(false))
    }, 160)
  }, [query])

  return (
    <Modal title={t('searchConversations')} closable onClose={onClose}>
      <div className={styles.searchField}>
        <IconSearchOutline16 />
        <input
          autoFocus
          value={query}
          className={styles.input}
          placeholder={t('searchConversationsPlaceholder')}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {!query.trim() ? (
        <div className={styles.hint}>{t('searchConversationsHint')}</div>
      ) : loading ? (
        <div className={styles.hint}>{t('searching')}</div>
      ) : hits.length === 0 ? (
        <div className={styles.hint}>{t('searchNoResults')}</div>
      ) : (
        <div className={styles.results}>
          {hits.map((hit) => (
            <button
              key={hit.id}
              type="button"
              className={styles.result}
              onClick={() => {
                selectSession(hit.id)
                closeMobileSider()
                onClose()
              }}
            >
              <span className={styles.resultTitle}>{hit.title}</span>
              {hit.snippet ? (
                <span className={styles.resultSnippet}>{hit.snippet}</span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </Modal>
  )
}
