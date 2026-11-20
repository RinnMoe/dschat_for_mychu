import * as z from 'zod'
import { shortText, widgetKey } from './schema.js'
import { surfaceSchema } from './surfaceSchema.js'

const scalar = z.union([z.string().max(800), z.number()])
const unit = z.string().trim().max(40).optional()

const tableFields = {
  columns: z.array(shortText).min(1).max(12),
  rows: z.array(z.array(scalar).max(12)).min(1).max(80),
}

function validateTableRows({ columns, rows }: { columns: string[]; rows: (string | number)[][] }) {
  return rows.every((row) => row.length === columns.length)
}

const rowShape = { path: ['rows'], message: 'Every row must have one cell per column.' }

export const tableDataSchema = z.strictObject(tableFields).refine(validateTableRows, rowShape)

// OpenIntelligentUI table-catalog.tsx and charts/bar-chart.tsx, adapted for the chat layout.
const tableSchema = tableDataSchema.safeExtend({
  type: z.literal('table'),
  title: shortText.optional(),
  sortable: z.boolean().optional(),
  source: shortText.optional(),
})

const barSchema = z.strictObject({
  type: z.literal('bar'),
  title: shortText.optional(),
  data: z
    .array(z.strictObject({ label: shortText, value: z.number() }))
    .min(1)
    .max(24),
  unit,
  source: shortText.optional(),
})

const unique = (values: string[]) => new Set(values).size === values.length

const dashboardSchema = z
  .strictObject({
    type: z.literal('dashboard'),
    metrics: z
      .array(z.strictObject({ id: widgetKey, label: shortText, unit }))
      .min(1)
      .max(6),
    periods: z
      .array(
        z.strictObject({
          label: shortText,
          points: z.array(shortText).min(1).max(60),
          series: z
            .array(
              z.strictObject({
                metric: widgetKey,
                values: z.array(z.number().min(-1e15).max(1e15)).min(1).max(60),
              })
            )
            .min(1)
            .max(6),
        })
      )
      .min(1)
      .max(6),
    source: shortText,
  })
  .refine(({ metrics, periods }) => {
    const ids = metrics.map(({ id }) => id)
    return (
      unique(ids) &&
      unique(periods.map(({ label }) => label)) &&
      periods.every(
        ({ points, series }) =>
          unique(series.map(({ metric }) => metric)) &&
          series.every(
            ({ metric, values }) => ids.includes(metric) && values.length === points.length
          )
      )
    )
  })

const value = z.number().min(-1e6).max(1e6)
const values = z.array(value).min(2).max(12)
const indices = z.array(z.number().int().nonnegative()).max(12)
export const timelineFrameSchema = z
  .strictObject({
    values: z
      .array(z.union([value, shortText.max(36)]))
      .min(2)
      .max(12)
      .describe('Ordered values or short stage labels for this frame.'),
    focus: indices.optional().describe('Zero-based positions currently inspected.'),
    settled: indices.optional().describe('Zero-based positions already resolved.'),
    text: shortText.describe('What changes or why the current step matters.'),
  })
  .refine(
    (frame) =>
      [...(frame.focus ?? []), ...(frame.settled ?? [])].every(
        (index) => index < frame.values.length
      ),
    { path: ['focus'], message: 'Highlight indexes must reference slots in this frame.' }
  )

const timelineSchema = z.union([
  z.strictObject({
    type: z.literal('timeline'),
    frames: z.array(timelineFrameSchema).min(1).max(120),
  }),
  z.strictObject({ type: z.literal('timeline'), algorithm: z.literal('bubbleSort'), values }),
])

export const followupTextSchema = z.string().trim().min(1).max(600)
const followupSchema = z
  .strictObject({
    type: z.literal('followup'),
    options: z
      .array(z.strictObject({ label: shortText, prompt: followupTextSchema }))
      .min(1)
      .max(8),
    allowCustom: z.boolean().optional(),
  })
  .refine(({ options }) => unique(options.map(({ label }) => label)))

export const nativeWidgetSchemas = {
  table: tableSchema,
  bar: barSchema,
  dashboard: dashboardSchema,
  timeline: timelineSchema,
  followup: followupSchema,
  surface: surfaceSchema,
}

export const nativeWidgetSchema = z.union(Object.values(nativeWidgetSchemas))

export type NativeWidget = z.infer<typeof nativeWidgetSchema>
export type DashboardWidget = z.infer<typeof dashboardSchema>
export type TimelineWidget = z.infer<typeof timelineSchema>
export type TimelineFrame = z.infer<typeof timelineFrameSchema>
export type FollowupWidget = z.infer<typeof followupSchema>
