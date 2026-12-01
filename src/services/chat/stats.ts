import { getVisibleMessages } from './branches.js'
import type { Session } from './types.js'

/** DeepSeek Flash 的上下文窗口，仅用于会话统计。 */
export const CONTEXT_WINDOW = 1_000_000

export type ConversationStats = {
  rounds: number
  steps: number
  modelMs: number
  toolMs: number | null
  ttftMs: number | null
  tps: number | null
  totalTokens: number
  uncachedInputTokens: number
  cacheReadTokens: number
  cacheCreationTokens: number
  outputTokens: number
  cacheHitPercent: number | null
  contextPercent: number | null
  contextUsedTokens: number
  contextWindow: number
}

/** 从当前可见分支的 usage 与时间戳汇总会话统计；旧消息缺少时间时相应指标为空。 */
export const computeConversationStats = (session: Session): ConversationStats => {
  const messages = getVisibleMessages(session)
  let rounds = 0
  let steps = 0
  let inputTokens = 0
  let outputTokens = 0
  let cacheReadTokens = 0
  let cacheCreationTokens = 0
  let modelMs = 0
  let toolMs = 0
  let hasToolMs = false
  let ttftTotal = 0
  let ttftCount = 0
  let lastInputTokens = 0

  for (const message of messages) {
    if (message.role === 'user') {
      rounds += 1
      continue
    }
    steps += message.stepCount ?? 1
    if (message.toolMs !== undefined) {
      toolMs += Math.max(0, message.toolMs)
      hasToolMs = true
    }
    const cumulativeUsage = message.totalUsage ?? message.usage
    if (cumulativeUsage) {
      inputTokens += cumulativeUsage.input_tokens
      outputTokens += cumulativeUsage.output_tokens
      cacheReadTokens += cumulativeUsage.cache_read_input_tokens
      cacheCreationTokens += cumulativeUsage.cache_creation_input_tokens
    }
    const lastUsage = message.usage ?? message.totalUsage
    if (lastUsage) {
      lastInputTokens =
        lastUsage.input_tokens + lastUsage.cache_read_input_tokens + lastUsage.cache_creation_input_tokens
    }
    if (message.startedAt !== undefined && message.endedAt !== undefined) {
      modelMs += Math.max(0, message.endedAt - message.startedAt)
    }
    if (message.startedAt !== undefined && message.firstTokenAt !== undefined) {
      ttftTotal += Math.max(0, message.firstTokenAt - message.startedAt)
      ttftCount += 1
    }
  }

  const inputTotal = inputTokens + cacheReadTokens + cacheCreationTokens
  return {
    rounds,
    steps,
    modelMs,
    toolMs: hasToolMs ? toolMs : null,
    ttftMs: ttftCount > 0 ? Math.round(ttftTotal / ttftCount) : null,
    tps: modelMs > 0 ? outputTokens / (modelMs / 1000) : null,
    totalTokens: inputTotal + outputTokens,
    uncachedInputTokens: inputTokens + cacheCreationTokens,
    cacheReadTokens,
    cacheCreationTokens,
    outputTokens,
    cacheHitPercent: inputTotal > 0 ? (cacheReadTokens / inputTotal) * 100 : null,
    contextPercent:
      lastInputTokens > 0 ? Math.min(100, (lastInputTokens / CONTEXT_WINDOW) * 100) : null,
    contextUsedTokens: lastInputTokens,
    contextWindow: CONTEXT_WINDOW,
  }
}
