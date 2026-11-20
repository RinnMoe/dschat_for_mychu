// Adapted from OpenIntelligentUI. See OPEN-INTELLIGENT-UI-NOTICE.md.

export const MAX_FRAME_HEIGHT = 960

export const clampReportedHeight = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.min(MAX_FRAME_HEIGHT, Math.max(1, Math.ceil(value)))
    : null

/** Trim fragments incomplete at the current stream boundary before sanitization. */
export function processPartialHtml(html: string): string {
  return html
    .replace(/<[^>]*$/, '')
    .replace(/<(style|script|head)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(style|script|head)\b[^>]*>[\s\S]*$/gi, '')
    .replace(/&(?:#x?[\da-f]*|[a-z][\da-z]*)$/i, '')
}
