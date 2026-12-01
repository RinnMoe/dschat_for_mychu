import { create } from 'zustand'
import type { AssistantMessage } from '../chat/types.js'
import { normalizeOpenUiDocument, splitOpenUiReply } from './replyParts.js'

const key = 'chat-demo:openui-reliability-v1'
const empty = {
  text: 0,
  valid: 0,
  normalized: 0,
  failed: 0,
  interrupted: 0,
  previews: 0,
  previewMs: 0,
  structure: 0,
  incomplete: 0,
  reference: 0,
  schema: 0,
  tool: 0,
  size: 0,
}
type Stats = typeof empty

const load = (): Stats => {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Stats>
    return Object.fromEntries(
      (Object.keys(empty) as (keyof Stats)[]).map((name) => {
        const value = saved?.[name] ?? 0
        return [name, Number.isFinite(value) && value >= 0 ? value : 0]
      })
    ) as Stats
  } catch {
    return empty
  }
}

export const useOpenUiReliability = create<Stats>(() => load())

const active = new Map<string, { start: number; preview?: number }>()

export const beginOpenUiObservation = (id: string) => {
  active.set(id, { start: performance.now() })
}

export const observeOpenUiPreview = (id: string) => {
  const run = active.get(id)
  if (run && run.preview === undefined) {
    run.preview = performance.now() - run.start
  }
}

const update = (outcome: keyof Stats, run: { preview?: number }, issue?: keyof Stats) => {
  const next = { ...useOpenUiReliability.getState() }
  next[outcome] += 1
  if (issue) {
    next[issue] += 1
  }
  if (run.preview !== undefined) {
    next.previews += 1
    next.previewMs += run.preview
  }
  useOpenUiReliability.setState(next)
  try {
    localStorage.setItem(key, JSON.stringify(next))
  } catch {
    // Use in-memory counters when storage is unavailable.
  }
}

export const finishOpenUiObservation = async (reply: AssistantMessage) => {
  const run = active.get(reply.id)
  if (!run) {
    return
  }
  active.delete(reply.id)
  if (reply.status !== 'done' || reply.stopReason !== 'end_turn') {
    update('interrupted', run)
    return
  }
  const text = reply.blocks
    .slice(reply.blocks.findLastIndex((block) => block.type !== 'text') + 1)
    .map((block) => (block.type === 'text' && !block.isTemplate ? block.text : ''))
    .join('')
  try {
    const { openUiProgramIssue } = await import('./library.js')
    if (reply.openUiFormat === 'tool') {
      const widgets = reply.blocks.filter(
        (block): block is Extract<(typeof reply.blocks)[number], { type: 'openui_widget' }> =>
          block.type === 'openui_widget'
      )
      if (!widgets.length) {
        update('text', run)
        return
      }
      const failed = widgets.find((w) => w.phase !== 'done' || !w.program.trim())
      if (failed) {
        update('failed', run, openUiProgramIssue(failed.program) ?? 'structure')
        return
      }
      const issue = widgets.map((w) => openUiProgramIssue(w.program)).find((entry) => entry !== null)
      if (issue) {
        update('failed', run, issue)
      } else {
        update('valid', run)
      }
      return
    }
    if (reply.openUiFormat === 'raw-document') {
      const issue = openUiProgramIssue(text)
      update(issue ? 'failed' : 'valid', run, issue ?? undefined)
      return
    }
    const normalized = normalizeOpenUiDocument(text)
    const parts = splitOpenUiReply(normalized ?? text).filter((part) => part.type === 'openui')
    if (!parts.length) {
      update('text', run)
      return
    }
    const issue = parts
      .map((part) =>
        part.tooLarge ? 'size' : !part.closed ? 'incomplete' : openUiProgramIssue(part.program)
      )
      .find((entry) => entry !== null)
    if (issue) {
      update('failed', run, issue)
    } else {
      const repaired =
        (normalized !== undefined && normalized !== text) || parts.some((part) => part.recovered)
      update(repaired ? 'normalized' : 'valid', run)
    }
  } catch {
    update('failed', run, 'structure')
  }
}
