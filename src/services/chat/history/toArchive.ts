import type { ServerToolUseBlock } from '../../api/types.js'
import { getVisibleMessages, normalizeSession } from '../branches.js'
import { describeReply } from '../describe.js'
import type { AssistantMessage, Message, ReplyBlock, Session, UserMessage } from '../types.js'
import type {
  ChatMessage,
  ChatMessageStatus,
  FileEntry,
  Fragment,
  SessionFile,
  SessionIndexEntry,
} from './format.js'

export type ExportImage = (file: { id: string; name: string; isImage: boolean }) => string | null

const iso = (ms: number) => new Date(ms).toISOString()

const isoOrNull = (value: string | null) => {
  const ms = value === null ? NaN : Date.parse(value)
  return Number.isFinite(ms) ? iso(ms) : null
}

const userFragments = (message: UserMessage, exportImage: ExportImage): Fragment[] => {
  const files = message.files.map((file): FileEntry => {
    const isImage = file.isImage
    return {
      id: file.id,
      file_name: file.name,
      file_size: file.size,
      token_usage: null,
      inserted_at: iso(message.createdAt),
      export_path: exportImage({ id: file.id, name: file.name, isImage }),
      is_image: isImage,
      width: null,
      height: null,
    }
  })
  return [
    ...(files.length > 0 ? [{ type: 'FILE' as const, files }] : []),
    { type: 'REQUEST', content: message.content },
  ]
}

const serverToolFragment = (
  tool: ServerToolUseBlock,
  result: ReplyBlock | undefined
): Fragment[] => {
  const { input } = tool
  if (input.action === 'search') {
    const items = result?.type === 'web_search_tool_result' ? result.content : []
    return [
      {
        type: 'TOOL_SEARCH',
        queries: input.queries,
        status:
          result?.type !== 'web_search_tool_result'
            ? 'WIP'
            : items.some((item) => item.type === 'web_search_tool_result_error')
              ? 'FAILED'
              : 'FINISHED',
        results: items.flatMap((item) =>
          item.type === 'web_search_result'
            ? [
                {
                  url: item.url,
                  title: item.title,
                  snippet: item.snippet,
                  published_at: isoOrNull(item.page_age),
                  site_name: item.site_name,
                  site_icon: item.site_icon ?? null,
                },
              ]
            : []
        ),
      },
    ]
  }
  if (input.action === 'read_link') {
    return result?.type === 'web_fetch_tool_result' &&
      result.kind === 'read_link' &&
      result.content.type === 'web_fetch_result' &&
      result.signature?.trim()
      ? [
          {
            type: 'READ_LINK',
            results: [
              {
                ...(result.content.url || input.url
                  ? { url: result.content.url || input.url }
                  : {}),
                title: result.content.content.title,
                signature: result.signature,
              },
            ],
          },
        ]
      : []
  }
  const content = result?.type === 'web_fetch_tool_result' ? result.content : undefined
  const page = content?.type === 'web_fetch_result' ? content : undefined
  const status = !content ? 'WIP' : page ? 'FINISHED' : 'FAILED'
  if (input.action === 'find_in_page') {
    return [{ type: 'TOOL_FIND', status, pattern: input.pattern }]
  }
  return [
    {
      type: 'TOOL_OPEN',
      status,
      url: input.url || page?.url || null,
      title: page?.content.title ?? null,
      snippet: page ? '' : null,
      site_name: null,
      published_at: page ? isoOrNull(page.published_at) : null,
    },
  ]
}

const CITATION_RE = /\[citation:\d+\]/g

const assistantFragments = (message: AssistantMessage): Fragment[] => {
  const { blocks } = message
  const results = new Map<string, ReplyBlock>()
  for (const block of blocks) {
    if (block.type === 'web_search_tool_result' || block.type === 'web_fetch_tool_result') {
      results.set(block.tool_use_id, block)
    }
  }
  const usedWeb = blocks.some((block) => block.type === 'server_tool_use')
  const fragments: Fragment[] = []
  let response: { type: 'RESPONSE' | 'TEMPLATE_RESPONSE'; content: string } | undefined

  const flushResponse = () => {
    if (response) {
      fragments.push(response)
      response = undefined
    }
  }

  for (const block of blocks) {
    if (block.type === 'text') {
      const type = block.isTemplate ? 'TEMPLATE_RESPONSE' : 'RESPONSE'
      const content =
        type === 'RESPONSE' && usedWeb ? block.text.replace(CITATION_RE, '') : block.text
      if (response?.type === type) {
        response.content += content
      } else {
        flushResponse()
        response = { type, content }
      }
      continue
    }
    flushResponse()
    if (block.type === 'thinking') {
      const elapsedSecs =
        block.elapsedSeconds ??
        (block.startedAt !== undefined && block.endedAt !== undefined
          ? Math.max(0, Math.round((block.endedAt - block.startedAt) / 1000))
          : null)
      fragments.push({
        type: 'THINK',
        content: block.thinking,
        elapsed_secs: elapsedSecs,
      })
    } else if (block.type === 'server_tool_use') {
      fragments.push(...serverToolFragment(block, results.get(block.id)))
    } else if (block.type === 'tool_use') {
      fragments.push({
        type: 'TOOL_CALL',
        id: block.id,
        name: block.name,
        input: block.input,
      })
    } else if (block.type === 'tool_result') {
      fragments.push({
        type: 'TOOL_RESULT',
        tool_use_id: block.tool_use_id,
        content: block.content,
        status: block.status,
      })
    } else if (block.type === 'openui_widget' && block.phase === 'done' && block.program.trim()) {
      fragments.push({ type: 'RESPONSE', content: block.program })
    }
  }
  flushResponse()

  const notice = describeReply(message)
  if (notice && notice.presentation !== 'response' && message.status === 'error') {
    fragments.push({ type: 'TIP', content: notice.text, style: 'CAUTION' })
  }
  return fragments
}

const toChatStatus = (message: AssistantMessage): ChatMessageStatus => {
  if (message.stopReason === 'refusal') {
    return 'CONTENT_FILTER'
  }
  if (message.stopReason === 'max_tokens') {
    return 'INCOMPLETE'
  }
  switch (message.status) {
    case 'pending':
    case 'streaming':
      return 'WIP'
    case 'done':
      return 'FINISHED'
    case 'stopped':
      return 'INCOMPLETE'
    case 'error':
      return 'FAILED'
  }
}

const accumulatedTokens = (message: AssistantMessage): number => {
  const usage = message.totalUsage ?? message.usage
  if (!usage) {
    return 0
  }
  return (
    usage.input_tokens +
    usage.cache_read_input_tokens +
    usage.cache_creation_input_tokens +
    usage.output_tokens
  )
}

export const toSessionFile = (session: Session, exportImage: ExportImage): SessionFile => {
  const normalized = normalizeSession(session)
  const visible = getVisibleMessages(normalized)
  const localIds = new Map<string, number>()
  normalized.messages.forEach((message, index) => {
    localIds.set(message.id, index + 1)
  })

  const messages: ChatMessage[] = normalized.messages.map((message: Message, index) => {
    const id = index + 1
    const parent_id = message.parentId ? (localIds.get(message.parentId) ?? null) : null
    if (message.role === 'user') {
      return {
        id,
        parent_id,
        role: 'USER',
        status: 'FINISHED',
        thinking_enabled: false,
        search_enabled: false,
        accumulated_token_usage: 0,
        inserted_at: iso(message.createdAt),
        fragments: userFragments(message, exportImage),
      }
    }
    return {
      id,
      parent_id,
      role: 'ASSISTANT',
      status: toChatStatus(message),
      thinking_enabled: Boolean(message.thinking),
      search_enabled: Boolean(message.search),
      ...(message.openUi ? { openui_enabled: true as const } : {}),
      accumulated_token_usage: accumulatedTokens(message),
      inserted_at: iso(message.createdAt),
      fragments: assistantFragments(message),
    }
  })

  const lastVisible = visible.at(-1)
  const current_message_id = lastVisible
    ? (localIds.get(lastVisible.id) ?? messages.at(-1)?.id ?? 0)
    : 0

  return {
    id: normalized.id,
    title: normalized.title.trim() ? normalized.title : null,
    pinned: false,
    current_message_id,
    inserted_at: iso(normalized.createdAt),
    updated_at: iso(normalized.updatedAt),
    messages,
  }
}

export const toIndexEntry = (session: SessionFile): SessionIndexEntry => ({
  id: session.id,
  title: session.title,
  pinned: session.pinned,
  message_count: session.messages.length,
  inserted_at: session.inserted_at,
  updated_at: session.updated_at,
})
