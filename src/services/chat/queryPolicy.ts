import type { CreateMessageRequest, MessageParam } from '../api/types.js'
import type { AssistantMessage, Message } from './types.js'

// Persisted calls can predate this WebView's registry or belong to a removed tool.
// The host reserves mychu_* for campus queries, except its feedback namespace.
export const isCampusToolName = (name?: string): boolean =>
  Boolean(name?.startsWith('mychu_') && !name.startsWith('mychu_feedback_'))

const hasCampusBlocks = (
  blocks: readonly { type: string; id?: string; name?: string; tool_use_id?: string }[]
): boolean => {
  const known = new Set<string>()
  for (const block of blocks) {
    if (block.type === 'tool_use') {
      if (isCampusToolName(block.name)) { return true }
      if (block.id) { known.add(block.id) }
    }
    // An orphaned historical result has no verifiable origin.
    if (block.type === 'tool_result' && (!block.tool_use_id || !known.has(block.tool_use_id))) {
      return true
    }
  }
  return false
}

const assistantHasCampusProvenance = (message: AssistantMessage): boolean =>
  Boolean(message.campusData) || hasCampusBlocks(message.blocks)

export const hasCampusContext = (
  messages: readonly MessageParam[],
  prefix?: AssistantMessage,
  history?: readonly Message[]
): boolean => {
  if (prefix && assistantHasCampusProvenance(prefix)) { return true }
  if (history?.some((message) => message.role === 'assistant' && assistantHasCampusProvenance(message))) {
    return true
  }
  const known = new Set<string>()
  for (const message of messages) {
    if (typeof message.content === 'string') { continue }
    for (const block of message.content) {
      if (block.type === 'tool_use') {
        if (isCampusToolName(block.name)) { return true }
        known.add(block.id)
      }
      if (block.type === 'tool_result' && !known.has(block.tool_use_id)) { return true }
    }
  }
  return false
}

export const serverToolsForContext = (
  messages: readonly MessageParam[],
  search: boolean,
  prefix?: AssistantMessage,
  history?: readonly Message[]
): CreateMessageRequest['tools'] => {
  if (hasCampusContext(messages, prefix, history)) { return [] }
  const tools: CreateMessageRequest['tools'] = [
    { type: 'deepseek_read_url', name: 'deepseek_read_url' },
  ]
  if (search) {
    tools.push({ type: 'deepseek_web_search', name: 'deepseek_web_search' })
  }
  return tools
}
