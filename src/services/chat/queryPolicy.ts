import type { CreateMessageRequest, MessageParam } from '../api/types.js'
import type { AssistantMessage } from './types.js'

// Persisted calls can predate this WebView's registry or belong to a removed tool.
// The host reserves mychu_* for campus queries, except its feedback namespace.
const campusCall = (block: { type: string; name?: string }) =>
  block.type === 'tool_use' && block.name?.startsWith('mychu_') &&
  !block.name.startsWith('mychu_feedback_')

export const serverToolsForContext = (
  messages: MessageParam[],
  search: boolean,
  prefix?: AssistantMessage
): CreateMessageRequest['tools'] => {
  if (prefix?.blocks.some(campusCall)) { return [] }
  const known = new Set<string>()
  for (const message of messages) {
    if (typeof message.content === 'string') { continue }
    for (const block of message.content) {
      if (block.type === 'tool_use') {
        if (campusCall(block)) { return [] }
        known.add(block.id)
      }
      // An orphaned historical result has no verifiable origin.
      if (block.type === 'tool_result' && !known.has(block.tool_use_id)) { return [] }
    }
  }
  const tools: CreateMessageRequest['tools'] = [
    { type: 'deepseek_read_url', name: 'deepseek_read_url' },
  ]
  if (search) {
    tools.push({ type: 'deepseek_web_search', name: 'deepseek_web_search' })
  }
  return tools
}
