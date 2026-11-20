import * as z from 'zod'
import { MAX_WIDGET_SIZE, shortText } from './schema.js'
import { eventValue, stateKey, surfaceKey, surfaceStateSchema } from './surfaceData.js'

const label = shortText
const staticText = z.string().max(1600)
const binding = z.strictObject({ bind: stateKey })
const text = z.union([staticText, binding])
const children = z.array(surfaceKey).min(1).max(24)
const nodeType = z.object({ id: surfaceKey, visible: stateKey.optional() })
const group = nodeType.extend({ kind: z.enum(['stack', 'row']), children }).strict()
const option = z.strictObject({ label, value: z.string().min(1).max(160) })

const action = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('dispatch'), name: surfaceKey }),
  z.strictObject({ type: z.literal('reset') }),
  z.strictObject({ type: z.literal('copy'), text }),
  z.strictObject({ type: z.literal('sendPrompt'), text, validate: z.boolean().optional() }),
  z.strictObject({ type: z.literal('openLink'), url: text }),
  z.strictObject({ type: z.literal('saveHtml') }),
])
export type SurfaceAction = z.infer<typeof action>

const field = nodeType
  .extend({
    kind: z.literal('field'),
    control: z.enum(['text', 'textarea', 'number', 'range', 'date', 'checkbox', 'select']),
    label,
    bind: stateKey,
    required: z.boolean().optional(),
    options: z.array(option).min(1).max(20).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    step: z.number().positive().optional(),
  })
  .strict()
  .refine(
    (item) =>
      (item.control !== 'select' || !!item.options) &&
      (item.min === undefined || item.max === undefined || item.min <= item.max)
  )
const data = nodeType
  .extend({
    kind: z.enum(['timeline', 'plot', 'map', 'scene', 'gallery']),
    label,
    data: stateKey,
  })
  .strict()

export const surfaceNodeSchema = z.union([
  group,
  nodeType.extend({ kind: z.literal('text'), value: text }).strict(),
  nodeType
    .extend({ kind: z.literal('metric'), label, value: text, unit: label.optional() })
    .strict(),
  field,
  nodeType.extend({ kind: z.literal('button'), label, action }).strict(),
  nodeType
    .extend({
      kind: z.literal('table'),
      label,
      columns: z.array(label).min(1).max(12),
      rows: stateKey,
      search: z.boolean().optional(),
      csv: z.boolean().optional(),
    })
    .strict(),
  data,
])
export type SurfaceNode = z.infer<typeof surfaceNodeSchema>
export type SurfaceText = z.infer<typeof text>

export const surfaceSchema = z
  .strictObject({
    type: z.literal('surface'),
    root: surfaceKey,
    nodes: z.array(surfaceNodeSchema).min(1).max(64),
    state: surfaceStateSchema,
    program: z.string().trim().min(1).max(MAX_WIDGET_SIZE).optional(),
    interval: z.number().int().min(250).max(5000).optional(),
  })
  .refine(
    (surface) => {
      const nodes = new Map(surface.nodes.map((node) => [node.id, node]))
      if (nodes.size !== surface.nodes.length || (surface.interval && !surface.program)) {
        return false
      }

      const seen = new Set<string>()
      const queue = [{ id: surface.root, depth: 0 }]
      while (queue.length) {
        const entry = queue.pop()
        if (!entry || entry.depth > 8 || seen.has(entry.id)) {
          return false
        }
        const node = nodes.get(entry.id)
        if (!node || (node.kind === 'field' && !Object.hasOwn(surface.state, node.bind))) {
          return false
        }
        seen.add(entry.id)
        if ('children' in node) {
          queue.push(...node.children.map((id) => ({ id, depth: entry.depth + 1 })))
        }
      }
      return seen.size === nodes.size
    },
    {
      path: ['root'],
      message:
        'Use each node exactly once in the root tree, bind fields to state, and use an interval only with a program.',
    }
  )

export type Surface = z.infer<typeof surfaceSchema>
export const surfaceEventSchema = z.strictObject({
  name: surfaceKey,
  value: eventValue.optional(),
  bind: stateKey.optional(),
})
export type SurfaceEvent = z.infer<typeof surfaceEventSchema>
