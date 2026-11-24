import { fromMarkdown } from 'mdast-util-from-markdown'

type ReplyPart =
  | { type: 'markdown'; offset: number; text: string }
  | { type: 'openui'; offset: number; program: string; closed: boolean; tooLarge: boolean }

const maxBlocks = 3
const maxProgramLength = 32768
const maxDocumentLength = 65536
const opening = /^ {0,3}(`{3,}|~{3,})openui(?:-lang)?[ \t]*$/
const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/

export const isOpenUiDocument = (text: string) => /^\s*root[ \t]*=[ \t]*[A-Z]\w*[ \t]*\(/.test(text)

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
  if (!text.includes('openui')) {
    return [{ type: 'markdown', text, offset: 0 }]
  }

  const parts: ReplyPart[] = []
  let cursor = 0
  let count = 0
  for (const node of fromMarkdown(text).children) {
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
  if (cursor < text.length) {
    parts.push({ type: 'markdown', offset: cursor, text: text.slice(cursor) })
  }
  return parts
}

export const proseFromOpenUiReply = (text: string) =>
  splitOpenUiReply(text)
    .flatMap((part) => (part.type === 'markdown' ? [part.text.trim()] : []))
    .filter(Boolean)
    .join('\n\n')
