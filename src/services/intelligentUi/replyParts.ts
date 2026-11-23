import { fromMarkdown } from 'mdast-util-from-markdown'
import { MAX_WIDGET_SIZE, openRecordSchema, startSchema, type OpenGenUIContent } from './schema.js'

import { nativeWidgetSchema, type NativeWidget } from './nativeSchema.js'

const language = 'mychu-ui-v1'
const reserved = /^mychu-ui-v\d+$/
const enclosingFence = /^ {0,3}(\x60{3,}|~{3,})/
const bareHeader =
  /^ {0,3}\{(?=[^\r\n]*"type"[ \t]*:[ \t]*"start")(?=[^\r\n]*"renderer"[ \t]*:[ \t]*"(?:native|sandbox)")/m
const recordLine = /^ {0,3}\{/
const maxActivities = 6

type Span = { start: number; end: number }
type Header = { title: string; summary: string }
export type NativeActivity = Header & { kind: 'native'; widgets: NativeWidget[]; complete: boolean }
export type Activity =
  | NativeActivity
  | (Header & { kind: 'sandbox'; content: OpenGenUIContent })
  | (Header & { kind: 'pending' | 'fallback' })

export function serializeNativeActivity({ title, summary, widgets }: NativeActivity): string {
  const fence = String.fromCharCode(96).repeat(3)
  return [
    '',
    '',
    fence + language,
    JSON.stringify({ type: 'start', renderer: 'native', title, summary }),
    ...widgets.map((widget) => JSON.stringify(widget)),
    fence,
    '',
    '',
  ].join('\n')
}
type MarkdownSpan = Span & { type: 'markdown' }
type ActivitySpan = Span & { type: 'activity'; activity: Activity }
export type ReplySpan = MarkdownSpan | ActivitySpan

const parseJson = (line: string): unknown => {
  try {
    return JSON.parse(line) as unknown
  } catch {
    return undefined
  }
}

function parseActivity(
  value: string,
  {
    completeLine,
    closed,
    streaming,
    capacity,
    bare = false,
  }: {
    completeLine: boolean
    closed: boolean
    streaming: boolean
    capacity: number
    bare?: boolean
  }
): Activity {
  const lines = value.split('\n')
  if (!completeLine) {
    lines.pop()
  }
  const records = lines.filter((line) => line.trim())
  const start = startSchema.safeParse(parseJson(records[0] ?? ''))
  const header = start.success ? start.data : { title: '', summary: '' }
  const fallback: Activity = { kind: 'fallback', title: header.title, summary: header.summary }
  if (capacity < 1 || value.length > MAX_WIDGET_SIZE || records.length > 66) {
    return fallback
  }
  if (!start.success && (bare || !closed)) {
    return streaming && !closed && records.length === 0
      ? { ...fallback, kind: 'pending' }
      : fallback
  }

  const payload = records.slice(start.success ? 1 : 0).map(parseJson)
  const pending = streaming && !closed
  if (!start.success || start.data.renderer === 'native') {
    if (payload.length === 0 && pending) {
      return { ...fallback, kind: 'pending' }
    }
    if (payload.length < 1 || payload.length > capacity || (!closed && !streaming)) {
      return fallback
    }
    const widgets: NativeWidget[] = []
    for (const item of payload) {
      const widget = nativeWidgetSchema.safeParse(item)
      // The versioned fence can recover native controls without a start record.
      // A surface can run code and needs its own explicit header and description.
      if (!widget.success || (!start.success && widget.data.type === 'surface')) {
        return fallback
      }
      widgets.push(widget.data)
    }
    return { ...fallback, kind: 'native', widgets, complete: closed }
  }

  const content: OpenGenUIContent = {
    css: '',
    cssComplete: false,
    html: [],
    htmlComplete: closed,
    generating: pending,
  }
  for (const item of payload) {
    if (content.jsFunctions !== undefined) {
      // Some unfenced replies append a native record without its own start header.
      if (bare && nativeWidgetSchema.safeParse(item).success) {
        continue
      }
      return fallback
    }
    const record = openRecordSchema.safeParse(item)
    if (!record.success) {
      return fallback
    }
    const { type, value } = record.data
    if (type === 'css') {
      if (content.cssComplete || content.html.length > 0) {
        return fallback
      }
      content.css = value
      content.cssComplete = true
    } else if (type === 'html') {
      content.cssComplete = true
      content.html.push(value)
    } else {
      if (content.html.length === 0 || !value.trim()) {
        return fallback
      }
      content.jsFunctions = value
    }
  }
  if (content.html.join('').trim() && closed) {
    return { ...fallback, kind: 'sandbox', content }
  }
  if (pending) {
    return content.html.length
      ? { ...fallback, kind: 'sandbox', content }
      : { ...fallback, kind: 'pending' }
  }
  return fallback
}

function bareBlockEnd(text: string, start: number): number {
  let end = start
  for (let offset = start; offset < text.length; ) {
    const newline = text.indexOf('\n', offset)
    const lineEnd = newline === -1 ? text.length : newline
    const next = newline === -1 ? text.length : newline + 1
    const line = text.slice(offset, lineEnd)
    if (recordLine.test(line)) {
      if (offset !== start && bareHeader.test(line)) {
        break
      }
      end = next
    } else if (line.trim()) {
      break
    }
    offset = next
  }
  return end
}

/** Retains source offsets so citations and ZIP export can address visible text only. */
export function splitReplyText(
  text: string,
  streaming: boolean,
  completed = !streaming,
  interactiveRepliesEnabled = true
): ReplySpan[] {
  if (!interactiveRepliesEnabled) {
    return [{ type: 'markdown', start: 0, end: text.length }]
  }
  const tail = streaming ? text.slice(text.lastIndexOf('\n') + 1) : ''
  const partialLanguage = /^ {0,3}(?:\x60{3,}|~{3,})(mych[\w-]*)$/.exec(tail)?.[1]
  const pendingFence = partialLanguage !== undefined && language.startsWith(partialLanguage)
  if (!text.includes('mychu-ui-v') && !pendingFence && !bareHeader.test(text)) {
    return [{ type: 'markdown', start: 0, end: text.length }]
  }

  const spans: ReplySpan[] = []
  let cursor = 0
  let count = 0
  const addActivity = (start: number, end: number, activity: Activity) => {
    if (cursor < start) {
      spans.push({ type: 'markdown', start: cursor, end: start })
    }
    spans.push({ type: 'activity', start, end, activity })
    count += activity.kind === 'native' ? activity.widgets.length : 1
    cursor = end
  }
  const bareHeaders = new RegExp(bareHeader.source, 'gm')
  for (const node of fromMarkdown(text).children) {
    if (!node.position) {
      continue
    }
    const start = node.position.start.offset ?? 0
    const end = node.position.end.offset ?? text.length
    const source = text.slice(start, end)
    if (node.type === 'paragraph') {
      for (const found of source.matchAll(bareHeaders)) {
        const blockStart = start + found.index
        if (blockStart < cursor) {
          continue
        }
        const blockEnd = bareBlockEnd(text, blockStart)
        const value = text.slice(blockStart, blockEnd)
        addActivity(
          blockStart,
          blockEnd,
          parseActivity(value, {
            completeLine: !streaming || value.endsWith('\n'),
            closed: completed,
            streaming,
            capacity: maxActivities - count,
            bare: true,
          })
        )
      }
      continue
    }
    if (node.type !== 'code' || !node.lang || start < cursor) {
      continue
    }
    const delimiter = enclosingFence.exec(source)?.[1]
    const partial = pendingFence && start >= text.length - tail.length
    if (!delimiter || (!reserved.test(node.lang) && !partial)) {
      continue
    }
    const closing = enclosingFence.exec(source.slice(source.lastIndexOf('\n') + 1))?.[1]
    const closed =
      source.includes('\n') &&
      !!closing &&
      closing[0] === delimiter[0] &&
      closing.length >= delimiter.length &&
      source.slice(source.lastIndexOf('\n') + 1).trim() === closing
    addActivity(
      start,
      end,
      partial
        ? { kind: 'pending', title: '', summary: '' }
        : parseActivity(node.value, {
            completeLine: closed || /[\r\n]$/.test(source),
            closed,
            streaming,
            capacity: node.lang === language ? maxActivities - count : 0,
          })
    )
  }
  if (cursor < text.length || spans.length === 0) {
    spans.push({ type: 'markdown', start: cursor, end: text.length })
  }
  return spans
}
