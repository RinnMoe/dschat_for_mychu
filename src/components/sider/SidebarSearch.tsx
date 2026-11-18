import { useEffect, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  resetConversationSearch,
  searchConversations,
  type ConversationSearchHit,
} from '../../services/chat/conversationSearch.js'
import { IconSearchOutline16 } from '../base/icons.js'
import styles from './SidebarSearch.module.css'

/** 侧边栏内联搜索：Fuse.js 提供模糊匹配，结果直接替换会话列表。 */
export const SidebarSearch = ({
  onSelect,
}: {
  onSelect: (id: string) => void
}) => {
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
    <div className={styles.search}>
      <div className={styles.field}>
        <IconSearchOutline16 />
        <input
          autoFocus
          value={query}
          className={styles.input}
          placeholder={t('searchConversationsPlaceholder')}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setQuery('')
            }
          }}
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
              onClick={() => onSelect(hit.id)}
            >
              <span className={styles.resultTitle}>{hit.title}</span>
              {hit.snippet ? (
                <span className={styles.resultSnippet}>{hit.snippet}</span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
