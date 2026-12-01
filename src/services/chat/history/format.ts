export const EXPORT_FORMAT_VERSION = 1

export type Iso8601Utc = string

export type Manifest = {
  export_format_version: typeof EXPORT_FORMAT_VERSION
}

export type SessionIndexEntry = {
  id: string
  title: string | null
  pinned: boolean
  message_count: number
  inserted_at: Iso8601Utc
  updated_at: Iso8601Utc
}

export type SessionFile = {
  id: string
  title: string | null
  pinned: boolean
  current_message_id: number
  inserted_at: Iso8601Utc
  updated_at: Iso8601Utc
  messages: ChatMessage[]
}

export type ChatRole = 'USER' | 'ASSISTANT'

export type ChatMessageStatus =
  | 'WIP'
  | 'FINISHED'
  | 'CONTENT_FILTER'
  | 'FAILED'
  | 'INCOMPLETE'
  | 'CONTEXT_LENGTH_EXCEEDED'
  | 'TIMEOUT'

export type ChatMessage = {
  id: number
  parent_id: number | null
  role: ChatRole
  status: ChatMessageStatus
  thinking_enabled: boolean
  search_enabled: boolean
  openui_enabled?: true
  accumulated_token_usage: number
  inserted_at: Iso8601Utc
  fragments: Fragment[]
}

export type RequestFragment = { type: 'REQUEST'; content: string }
export type ResponseFragment = { type: 'RESPONSE'; content: string }
export type ThinkFragment = {
  type: 'THINK'
  content: string
  elapsed_secs: number | null
}
export type TemplateResponseFragment = { type: 'TEMPLATE_RESPONSE'; content: string }
export type TipStyle = 'INFO' | 'WARNING' | 'CAUTION'
export type TipFragment = { type: 'TIP'; content: string; style: TipStyle }
export type SearchStatus = 'WIP' | 'FINISHED' | 'FAILED'

export type SearchResult = {
  url: string
  title: string
  snippet: string
  published_at: Iso8601Utc | null
  site_name: string | null
  site_icon?: string | null
}

export type ToolSearchFragment = {
  type: 'TOOL_SEARCH'
  queries: string[]
  results: SearchResult[]
  status?: SearchStatus
}

export type ToolOpenFragment = {
  type: 'TOOL_OPEN'
  status: 'WIP' | 'FINISHED' | 'FAILED'
  url: string | null
  title: string | null
  snippet?: string | null
  site_name?: string | null
  published_at: Iso8601Utc | null
}

export type ToolFindFragment = {
  type: 'TOOL_FIND'
  status: 'WIP' | 'FINISHED' | 'NO_RESULT' | 'FAILED'
  pattern?: string
}

export type ReadLinkResult = {
  url?: string
  title?: string | null
  signature: string
}

export type ReadLinkFragment = { type: 'READ_LINK'; results: ReadLinkResult[] }

export type ToolCallFragment = {
  type: 'TOOL_CALL'
  id: string
  name: string
  input: Record<string, unknown>
}

export type ToolResultFragment = {
  type: 'TOOL_RESULT'
  tool_use_id: string
  content: string
  status: 'ok' | 'denied' | 'timeout' | 'stale' | 'error'
}

export type FileEntry = {
  id: string
  file_name: string
  file_size: number
  token_usage: number | null
  inserted_at: Iso8601Utc
  export_path: string | null
  is_image: boolean
  width: number | null
  height: number | null
}

export type FileFragment = { type: 'FILE'; files: FileEntry[] }

export type Fragment =
  | RequestFragment
  | ResponseFragment
  | ThinkFragment
  | TemplateResponseFragment
  | TipFragment
  | ToolSearchFragment
  | ToolOpenFragment
  | ToolFindFragment
  | ReadLinkFragment
  | ToolCallFragment
  | ToolResultFragment
  | FileFragment
