import { getVisibleMessages } from './branches.js'
import type { Session } from './types.js'

/** DeepSeek flash 的上下文窗口；仅用于进度展示，不作为计费依据。 */
export const CONTEXT_WINDOW = 128_000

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
  let ttftTotal = 0
  let ttftCount = 0
  let lastInputTokens = 0

  for (const message of messages) {
    if (message.role === 'user') {
      rounds += 1
      continue
    }
    steps += message.modelSteps ?? 1
    const usage = message.totalUsage ?? message.usage
    if (usage) {
      inputTokens += usage.input_tokens
      outputTokens += usage.output_tokens
      cacheReadTokens += usage.cache_read_input_tokens
      cacheCreationTokens += usage.cache_creation_input_tokens
    }
    if (message.usage) {
      const latest = message.usage
      lastInputTokens =
        latest.input_tokens + latest.cache_read_input_tokens + latest.cache_creation_input_tokens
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
    toolMs: null,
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
