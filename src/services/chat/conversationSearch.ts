import Fuse from 'fuse.js'
import { loadSession, loadSessionSummaries } from './db.js'
import type { Message, SessionSummary } from './types.js'

export type ConversationSearchHit = {
  id: string
  title: string
  snippet: string
}

type ConversationDocument = {
  id: string
  title: string
  text: string
}

const messageText = (message: Message): string => {
  if (message.role === 'user') {
    return message.content
  }
  return message.blocks
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
}

const toDocument = (
  summary: SessionSummary,
  messages: Message[]
): ConversationDocument => ({
  id: summary.id,
  title: summary.title || '未命名对话',
  text: messages.map(messageText).filter(Boolean).join('\n'),
})

let documents: ConversationDocument[] | null = null
let loading: Promise<ConversationDocument[]> | null = null

const loadDocuments = async (): Promise<ConversationDocument[]> => {
  if (documents) { return documents }
  if (loading) { return loading }
  loading = (async () => {
    const summaries = await loadSessionSummaries()
    const entries = await Promise.all(
      summaries.map(async (summary) => {
        const session = await loadSession(summary.id)
        return toDocument(summary, session?.messages ?? [])
      })
    )
    documents = entries
    return entries
  })()
  try {
    return await loading
  } finally {
    loading = null
  }
}

/** 打开搜索面板时刷新一次，避免导入或删除后仍命中旧文档。 */
export const resetConversationSearch = () => {
  documents = null
  loading = null
}

const snippetFor = (text: string, query: string): string => {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) { return '' }
  const position = normalized.toLocaleLowerCase().indexOf(query.toLocaleLowerCase())
  const start = position < 0 ? 0 : Math.max(0, position - 28)
  const end = Math.min(normalized.length, start + 96)
  return `${start > 0 ? '…' : ''}${normalized.slice(start, end)}${end < normalized.length ? '…' : ''}`
}

export const searchConversations = async (
  query: string
): Promise<ConversationSearchHit[]> => {
  const trimmed = query.trim()
  if (!trimmed) { return [] }
  const docs = await loadDocuments()
  // Fuse.js 负责模糊匹配/排序；这里只负责把命中结果转成可展示的摘要。
  const fuse = new Fuse(docs, {
    keys: [
      { name: 'title', weight: 2 },
      { name: 'text', weight: 1 },
    ],
    threshold: 0.35,
    ignoreLocation: true,
    minMatchCharLength: 1,
  })
  return fuse.search(trimmed, { limit: 30 }).map(({ item }) => ({
    id: item.id,
    title: item.title,
    snippet: snippetFor(item.text, trimmed),
  }))
}
