import * as z from 'zod'
import { surfaceStateSchema } from './surfaceData.js'

export const MAX_WIDGET_SIZE = 64 * 1024
export const widgetKey = z.string().regex(/^[a-zA-Z][\w-]{0,39}$/)
export const shortText = z.string().trim().min(1).max(240)

export function widgetLink(link: string) {
  try {
    const target = new URL(link)
    return target.protocol === 'https:' && !target.username && !target.password ? target : null
  } catch {
    return null
  }
}

export const startSchema = z.strictObject({
  type: z.literal('start'),
  renderer: z.enum(['native', 'sandbox']),
  title: shortText,
  summary: z.string().trim().min(1).max(1200),
})

export const openRecordSchema = z.strictObject({
  type: z.enum(['css', 'html', 'jsFunctions']),
  value: z.string().max(MAX_WIDGET_SIZE),
})

// The field names and completion flags follow upstream OpenGenUIContent.
// Each reply block owns one activity between the initial preview and ready states.
export type OpenGenUIContent = {
  css: string
  cssComplete: boolean
  html: string[]
  htmlComplete: boolean
  jsFunctions?: string
  generating: boolean
}

export const widgetStateSchema = surfaceStateSchema
export const widgetActionSchema = z.strictObject({
  name: widgetKey,
  value: z.string().max(800).optional(),
})
export type WidgetAction = z.infer<typeof widgetActionSchema>

const patchSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text'), key: widgetKey, value: z.string().max(1200) }),
  z.strictObject({ type: z.literal('value'), key: widgetKey, value: z.string().max(800) }),
  z.strictObject({ type: z.literal('visible'), key: widgetKey, value: z.boolean() }),
  z.strictObject({ type: z.literal('markup'), key: widgetKey, value: z.string().max(8192) }),
  z.strictObject({ type: z.literal('active'), key: widgetKey, value: z.boolean() }),
])
export type WidgetPatch = z.infer<typeof patchSchema>
export const patchesSchema = z.array(patchSchema).max(64)
export const updateSchema = z.strictObject({ state: widgetStateSchema, patches: patchesSchema })
