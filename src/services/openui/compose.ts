import { streamMessage } from '../api/client.js'
import type { ChatModel, MessageUsage } from '../api/types.js'
import { openUiProgramIssue, openUiWorkerInstructions } from './library.js'
import { normalizeOpenUiDocument } from './replyParts.js'

const WORKER_MAX_TOKENS = 32_768
const MAX_ANSWER_CONTEXT_CHARS = 6000
const MAX_QUESTION_CONTEXT_CHARS = 2000

const clipText = (value: string, maxLength: number) =>
  value.length > maxLength ? `${value.slice(0, maxLength)}\n...(已截断)` : value

export type ComposeOpenUiParams = {
  apiKey: string
  model: ChatModel
  thinking: boolean
  title?: string
  instructions: string
  data?: string
  questionText: string
  answerText: string
  signal: AbortSignal
  onUpdate: (update: { phase: 'thinking' | 'streaming'; program: string }) => void
}

export type ComposeOpenUiResult = {
  status: 'ok' | 'error'
  program: string
  issue: string | null
  usage?: MessageUsage
  error?: string
}

const buildWorkerPrompt = ({
  title,
  instructions,
  data,
  questionText,
  answerText,
}: Pick<
  ComposeOpenUiParams,
  'title' | 'instructions' | 'data' | 'questionText' | 'answerText'
>): string => {
  const sections: string[] = []
  if (title?.trim()) {
    sections.push(`Title: ${title.trim()}`)
  }
  sections.push(`UI Specification:\n${instructions.trim()}`)
  if (data?.trim()) {
    sections.push(`Data / Values:\n${data.trim()}`)
  }
  if (questionText.trim()) {
    sections.push(`User Question:\n${clipText(questionText.trim(), MAX_QUESTION_CONTEXT_CHARS)}`)
  }
  if (answerText.trim()) {
    sections.push(
      `Assistant Answer Context:\n${clipText(answerText.trim(), MAX_ANSWER_CONTEXT_CHARS)}`
    )
  }
  return sections.join('\n\n')
}

/**
 * 使用独立低思考子流生成 OpenUI Lang 程序：
 * - 思考阶段仅上报 phase: 'thinking'，从不暴露原始 thinking 文本；
 * - 文本开始到达后切为 phase: 'streaming' 并实时增量回调以驱动流式渲染；
 * - 完成后做解包与合法性校验，返回给主循环收尾或反馈给主模型。
 */
export const composeOpenUiWidget = async ({
  apiKey,
  model,
  thinking,
  title,
  instructions,
  data,
  questionText,
  answerText,
  signal,
  onUpdate,
}: ComposeOpenUiParams): Promise<ComposeOpenUiResult> => {
  const system = openUiWorkerInstructions()
  const prompt = buildWorkerPrompt({ title, instructions, data, questionText, answerText })
  let rawText = ''
  let usage: MessageUsage | undefined
  let streamingStarted = false

  onUpdate({ phase: 'thinking', program: '' })

  try {
    const events = streamMessage(
      apiKey,
      {
        model,
        system,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: WORKER_MAX_TOKENS,
        thinking: { type: thinking ? 'enabled' : 'disabled' },
        ...(thinking ? { output_config: { effort: 'low' } } : {}),
        safety_check: { level: 'high' },
        tools: [],
      },
      signal
    )

    for await (const event of events) {
      signal.throwIfAborted()
      if (event.type === 'message_start' && event.message.usage) {
        usage = event.message.usage
      } else if (event.type === 'message_delta' && event.usage) {
        usage = event.usage
      } else if (event.type === 'content_block_start') {
        if (event.content_block.type === 'text' && event.content_block.text) {
          rawText += event.content_block.text
          streamingStarted = true
          const preview = normalizeOpenUiDocument(rawText) ?? rawText
          onUpdate({ phase: 'streaming', program: preview })
        }
      } else if (event.type === 'content_block_delta') {
        if (event.delta.type === 'text_delta' && event.delta.text) {
          rawText += event.delta.text
          if (!streamingStarted && !rawText.trim()) {
            continue
          }
          streamingStarted = true
          const preview = normalizeOpenUiDocument(rawText) ?? rawText
          onUpdate({ phase: 'streaming', program: preview })
        }
        // thinking_delta 与 signature_delta 刻意忽略，不保存也不暴露内部 DSL 思考过程。
      }
    }

    const trimmed = rawText.trim()
    const normalized = (normalizeOpenUiDocument(trimmed) ?? trimmed).trim()
    if (!normalized) {
      return {
        status: 'error',
        program: '',
        issue: 'structure',
        usage,
        error: 'OpenUI worker produced an empty response',
      }
    }
    const issue = openUiProgramIssue(normalized)
    if (issue) {
      return {
        status: 'error',
        program: normalized,
        issue,
        usage,
        error: `OpenUI validation failed: ${issue}`,
      }
    }
    return {
      status: 'ok',
      program: normalized,
      issue: null,
      usage,
    }
  } catch (error) {
    if (signal.aborted) {
      throw error
    }
    return {
      status: 'error',
      program: (normalizeOpenUiDocument(rawText.trim()) ?? rawText.trim()).trim(),
      issue: 'stream',
      usage,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}
