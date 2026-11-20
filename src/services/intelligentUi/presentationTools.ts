import * as z from 'zod'
import type { ClientTool } from '../api/types.js'
import type { ClientToolResultPart, ClientToolUsePart, ReplyBlock } from '../chat/types.js'
import { calculationSchema, calculationSurface } from './calculation.js'
import {
  nativeWidgetSchemas,
  tableDataSchema,
  timelineFrameSchema,
  type NativeWidget,
} from './nativeSchema.js'
import { CUSTOM_UI_FORMAT } from './prompt.js'
import type { NativeActivity } from './replyParts.js'
import { shortText } from './schema.js'

export const MAX_PRESENTATION_ROUNDS = 3
const MAX_PRESENTATIONS = 6
const header = {
  title: shortText.describe('A short task-specific heading in the user’s language.'),
  summary: z
    .string()
    .trim()
    .min(1)
    .max(600)
    .describe('A concise, readable explanation or key result.'),
}
const columnIndex = z.number().int().min(0).max(11)
const chartSchema = z.strictObject({
  valueColumn: columnIndex.describe('Zero-based index of a column containing only numbers.'),
  labelColumn: columnIndex
    .optional()
    .describe('Zero-based category column. Defaults to the first column.'),
  unit: z.string().trim().max(40).optional(),
})
const comparisonTable = tableDataSchema.safeExtend({
  ...header,
  source: shortText.optional().describe('Source label or explicit assumption, when useful.'),
})
const comparisonSchema = comparisonTable.safeExtend({
  chart: chartSchema
    .optional()
    .describe('Include only when plotting one numeric column adds value.'),
})
const calculatorSchema = calculationSchema.safeExtend(header)
const stepsSchema = z.strictObject({
  ...header,
  frames: z
    .array(timelineFrameSchema)
    .min(2)
    .max(20)
    .describe('Ordered snapshots the user can step through.'),
})
const advancedSchema = z.strictObject({})
const widgetTypes = Object.keys(nativeWidgetSchemas) as (keyof typeof nativeWidgetSchemas)[]
const nativeInterfaceSchema = z.strictObject({
  ...header,
  widgets: z
    .array(z.object({ type: z.enum(widgetTypes) }).catchall(z.unknown()))
    .min(1)
    .max(MAX_PRESENTATIONS)
    .describe(
      'One or more records using the native interface format supplied by the previous tool.'
    ),
})

function tool(name: string, description: string, schema: z.ZodType): ClientTool {
  return { name, description, input_schema: z.toJSONSchema(schema, { target: 'draft-07' }) }
}

const comparisonTool = tool(
  'present_comparison',
  'Render a comparison table with sortable column headers and an optional bar chart. Use when the user needs to choose between options with comparable facts or asks for a sortable table. Enter numbers as numbers and keep units comparable. Use prose for a single fact or when the user wants prose only.',
  comparisonSchema
)
const calculatorTool = tool(
  'present_calculator',
  'Render adjustable numeric controls and results that update in place. Use when the answer changes with inputs the user may adjust. Provide realistic ranges, simple arithmetic and assumptions. Use prose for a fixed calculation.',
  calculatorSchema
)
const stepsTool = tool(
  'present_steps',
  'Render a walkthrough with previous, next and reset controls. Use when the user should be able to inspect changes at their own pace. Provide snapshots with short labels or slot values and what changes. Use prose for a brief static checklist.',
  stepsSchema
)
const customTool = tool(
  'get_custom_interface_format',
  'Use once when a useful custom interface needs a map, 3D, media, complex layout or interactions outside the native comparison, calculator and steps tools. This returns the format for generating that interface in the next part of the same reply.',
  advancedSchema
)
const nativeInterfaceTool = tool(
  'present_native_interface',
  'Render native widgets from the custom interface instructions. Submit each widget as an object in widgets. Use a surface record for map, 3D, media and composed controls.',
  nativeInterfaceSchema
)
const definitions = [comparisonTool, calculatorTool, stepsTool, customTool, nativeInterfaceTool]

export function availablePresentationTools(blocks: readonly ReplyBlock[]): ClientTool[] {
  const names = new Map<string, string>()
  const failed = new Map<string, number>()
  let customFormatDelivered = false
  for (const block of blocks) {
    if (block.type === 'tool_use') {
      names.set(block.id, block.name)
    }
    if (block.type === 'tool_result') {
      const name = names.get(block.tool_use_id)
      if (name && block.status === 'error') {
        failed.set(name, (failed.get(name) ?? 0) + 1)
      }
      if (name === customTool.name && block.status === 'ok') {
        customFormatDelivered = true
      }
    }
  }
  return definitions.filter(
    ({ name }) =>
      (failed.get(name) ?? 0) < 2 &&
      (name !== customTool.name || !customFormatDelivered) &&
      (name !== nativeInterfaceTool.name || customFormatDelivered)
  )
}

const makeActivity = (
  { title, summary }: { title: string; summary: string },
  widgets: NativeWidget[]
): NativeActivity => ({ kind: 'native', title, summary, widgets, complete: true })

function comparison(
  input: ClientToolUsePart,
  result: (content: object, presentation?: NativeActivity) => ClientToolResultPart,
  invalid: (error: z.ZodError) => ClientToolResultPart
) {
  const { chart, ...table } = input.input
  const parsed = comparisonTable.safeParse(table)
  if (!parsed.success) {
    return invalid(parsed.error)
  }
  const { columns, rows, source } = parsed.data
  const widgets: NativeWidget[] = [{ type: 'table', columns, rows, source }]
  let note: string | undefined
  if (chart !== undefined) {
    const selection = chartSchema.safeParse(chart)
    if (selection.success) {
      const { valueColumn, labelColumn = 0, unit } = selection.data
      const values = rows.map((row) => row[valueColumn])
      const labels = rows.map((row) => String(row[labelColumn] ?? '').trim())
      if (
        values.every((value): value is number => typeof value === 'number') &&
        labels.every((label) => label.length > 0 && label.length <= 240) &&
        rows.length <= 24
      ) {
        widgets.push({
          type: 'bar',
          title: columns[valueColumn],
          unit,
          data: values.map((value, index) => ({ label: labels[index], value })),
        })
      }
    }
    if (widgets.length === 1) {
      note =
        'Table rendered. Chart skipped because it needs valid labels and a numeric column with at most 24 rows.'
    }
  }
  return result({ status: 'rendered', note }, makeActivity(parsed.data, widgets))
}

export function resolvePresentationTools(
  calls: readonly ClientToolUsePart[],
  allowed: readonly ClientTool[],
  earlier: readonly ReplyBlock[]
): ClientToolResultPart[] {
  const available = new Set(allowed.map((tool) => tool.name))
  const displayed = new Set<string>()
  for (const block of earlier) {
    if (block.type === 'tool_result' && block.presentation) {
      block.presentation.widgets.forEach((widget) => displayed.add(JSON.stringify(widget)))
    }
  }

  return calls.map((call) => {
    const result = (content: object, presentation?: NativeActivity): ClientToolResultPart => {
      if (presentation) {
        const widgets = presentation.widgets.filter((widget) => {
          const id = JSON.stringify(widget)
          if (displayed.has(id) || displayed.size >= MAX_PRESENTATIONS) {
            return false
          }
          displayed.add(id)
          return true
        })
        if (widgets.length > 0) {
          return {
            type: 'tool_result',
            tool_use_id: call.id,
            status: 'ok',
            content: JSON.stringify({ ...content, summary: presentation.summary }),
            presentation: { ...presentation, widgets },
          }
        }
        content = {
          status: 'already_shown_or_limit',
          message: 'Continue with the answer without repeating this interface.',
        }
      }
      return {
        type: 'tool_result',
        tool_use_id: call.id,
        status: 'ok',
        content: JSON.stringify(content),
      }
    }
    const error = (
      reason: string,
      issues?: { field: string; problem: string }[]
    ): ClientToolResultPart => ({
      type: 'tool_result',
      tool_use_id: call.id,
      status: 'error',
      content: JSON.stringify({ status: 'invalid', reason, issues }),
    })
    const invalid = (err: z.ZodError, path: (string | number)[] = []) =>
      error(
        'Correct the parameters once if the interface still helps.',
        err.issues.slice(0, 5).map((issue) => ({
          field: [...path, ...issue.path].map(String).join('.') || 'input',
          problem: issue.code === 'custom' ? issue.message : issue.code,
        }))
      )

    if (!available.has(call.name)) {
      return error('This tool is unavailable. Continue with the answer.')
    }
    if (!call.inputComplete) {
      return error('Parameters were incomplete or too large. Use a smaller valid input.')
    }
    switch (call.name) {
      case comparisonTool.name:
        return comparison(call, result, invalid)
      case calculatorTool.name: {
        const parsed = calculatorSchema.safeParse(call.input)
        return parsed.success
          ? result(
              { status: 'rendered' },
              makeActivity(parsed.data, [calculationSurface(parsed.data)])
            )
          : invalid(parsed.error)
      }
      case stepsTool.name: {
        const parsed = stepsSchema.safeParse(call.input)
        return parsed.success
          ? result(
              { status: 'rendered' },
              makeActivity(parsed.data, [{ type: 'timeline', frames: parsed.data.frames }])
            )
          : invalid(parsed.error)
      }
      case customTool.name: {
        const parsed = advancedSchema.safeParse(call.input)
        if (!parsed.success) {
          return invalid(parsed.error)
        }
        available.delete(customTool.name)
        return result({ status: 'format_ready', instructions: CUSTOM_UI_FORMAT })
      }
      case nativeInterfaceTool.name: {
        const parsed = nativeInterfaceSchema.safeParse(call.input)
        if (!parsed.success) {
          return invalid(parsed.error)
        }
        const widgets: NativeWidget[] = []
        for (const [index, item] of parsed.data.widgets.entries()) {
          const validated = nativeWidgetSchemas[item.type].safeParse(item)
          if (!validated.success) {
            return invalid(validated.error, ['widgets', index])
          }
          widgets.push(validated.data)
        }
        return result({ status: 'rendered' }, makeActivity(parsed.data, widgets))
      }
      default:
        return error('This tool is unavailable. Continue with the answer.')
    }
  })
}
