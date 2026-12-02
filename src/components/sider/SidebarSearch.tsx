import { useTranslate } from '../../i18n/index.js'
import type { ConversationSearchHit } from '../../services/chat/conversationSearch.js'
import styles from './SidebarSearch.module.css'

/** 侧边栏内联搜索结果；输入框由 Sider 顶部承载。 */
export const SidebarSearchResults = ({
  query,
  hits,
  loading,
  onSelect,
}: {
  query: string
  hits: ConversationSearchHit[]
  loading: boolean
  onSelect: (id: string) => void
}) => {
  const t = useTranslate()
  if (!query.trim()) {
    return <div className={styles.hint}>{t('searchConversationsHint')}</div>
  }
  if (loading) {
    return (
      <div className={styles.hint}>
        <span className="mychu-shimmer-text">{t('searching')}</span>
      </div>
    )
  }
  if (hits.length === 0) {
    return <div className={styles.hint}>{t('searchNoResults')}</div>
  }
  return (
    <div className={styles.results}>
      {hits.map((hit) => (
        <button
          key={hit.id}
          type="button"
          className={styles.result}
          onClick={() => onSelect(hit.id)}
        >
          <span className={styles.resultTitle}>{hit.title}</span>
          {hit.snippet ? <span className={styles.resultSnippet}>{hit.snippet}</span> : null}
        </button>
      ))}
    </div>
  )
}
