import { fromMarkdown } from 'mdast-util-from-markdown'

export type ReplyPart =
  | { type: 'markdown'; offset: number; text: string }
  | {
      type: 'openui'
      offset: number
      program: string
      closed: boolean
      tooLarge: boolean
      recovered?: true
    }

const maxBlocks = 3
const maxProgramLength = 32768
const maxDocumentLength = 65536
const opening = /^ {0,3}(`{3,}|~{3,})openui(?:-lang)?[ \t]*$/
const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/

const documentStart = /^root[ \t]*=[ \t]*[A-Z]\w*[ \t]*\(/
const rootLine = new RegExp(documentStart.source, 'm')

export const isOpenUiDocument = (text: string) => documentStart.test(text.trimStart())

/** Unwrap a fenced document without changing any of the model's statements. */
export const normalizeOpenUiDocument = (text: string): string | undefined => {
  if (isOpenUiDocument(text)) {
    return text
  }
  if (!opening.test(text.trimStart().split(/\r?\n/, 1)[0])) {
    return undefined
  }
  const [code, extra] = fromMarkdown(text).children
  return !extra &&
    code?.type === 'code' &&
    (code.lang === 'openui' || code.lang === 'openui-lang') &&
    isOpenUiDocument(code.value)
    ? code.value
    : undefined
}

export const splitOpenUiReply = (text: string): ReplyPart[] => {
  if (isOpenUiDocument(text)) {
    const tooLarge = text.length > maxDocumentLength
    return [{ type: 'openui', offset: 0, program: tooLarge ? '' : text, closed: true, tooLarge }]
  }
  if (!text.includes('openui') && !rootLine.test(text)) {
    return [{ type: 'markdown', text, offset: 0 }]
  }

  const parts: ReplyPart[] = []
  let cursor = 0
  let count = 0
  const nodes = fromMarkdown(text).children
  for (const node of nodes) {
    if (
      node.type !== 'code' ||
      (node.lang !== 'openui-lang' && node.lang !== 'openui') ||
      !node.position
    ) {
      continue
    }
    const { start, end } = node.position
    if (start.offset === undefined || end.offset === undefined) {
      continue
    }
    const lines = text.slice(start.offset, end.offset).split(/\r?\n/)
    const fence = opening.exec(lines[0])?.[1]
    if (!fence) {
      continue
    }
    const last = closing.exec(lines.at(-1) ?? '')?.[1]
    const closed = lines.length > 1 && !!last && last.length >= fence.length && last[0] === fence[0]
    if (start.offset > cursor) {
      parts.push({ type: 'markdown', offset: cursor, text: text.slice(cursor, start.offset) })
    }
    count += 1
    const tooLarge = count > maxBlocks || node.value.length > maxProgramLength
    parts.push({
      type: 'openui',
      offset: start.offset,
      program: tooLarge ? '' : node.value,
      closed,
      tooLarge,
    })
    cursor = end.offset
  }

  // Recover a bare program after prose, outside code fences, quotes, and list items.
  const tail = nodes.slice(nodes.findLastIndex((node) => node.type === 'code') + 1)
  for (const node of tail) {
    if (node.type !== 'paragraph') {
      continue
    }
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (start === undefined || end === undefined) {
      continue
    }
    const match = rootLine.exec(text.slice(start, end))
    if (!match) {
      continue
    }
    const offset = start + match.index
    if (
      !node.children.some(
        (child) =>
          child.type === 'text' &&
          (child.position?.start.offset ?? Infinity) <= offset &&
          (child.position?.end.offset ?? 0) > offset
      )
    ) {
      continue
    }
    if (cursor < offset) {
      parts.push({ type: 'markdown', offset: cursor, text: text.slice(cursor, offset) })
    }
    const tooLarge = count >= maxBlocks || text.length - offset > maxDocumentLength
    parts.push({
      type: 'openui',
      offset,
      program: tooLarge ? '' : text.slice(offset),
      closed: true,
      tooLarge,
      recovered: true,
    })
    return parts
  }
  if (cursor < text.length || !parts.length) {
    parts.push({ type: 'markdown', offset: cursor, text: text.slice(cursor) })
  }
  return parts
}

export const proseFromOpenUiReply = (parts: ReplyPart[]) =>
  parts
    .flatMap((part) => (part.type === 'markdown' ? [part.text.trim()] : []))
    .filter(Boolean)
    .join('\n\n')
