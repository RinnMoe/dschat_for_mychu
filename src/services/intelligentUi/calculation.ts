import * as z from 'zod'
import { shortText, widgetKey } from './schema.js'
import type { SurfaceState } from './surfaceData.js'
import type { Surface, SurfaceNode } from './surfaceSchema.js'

const numeric = z.number().min(-1e9).max(1e9)
const operand = z
  .union([numeric, widgetKey])
  .describe('A number or the ID of an input or earlier calculation.')
const operation = z.enum(['add', 'subtract', 'multiply', 'divide', 'at_least'])
const operators: Record<z.infer<typeof operation>, string> = {
  add: '+',
  subtract: '-',
  multiply: '*',
  divide: '/',
  at_least: '>=',
}

export const calculationSchema = z
  .strictObject({
    inputs: z
      .array(
        z.strictObject({
          id: widgetKey,
          label: shortText.max(140),
          unit: z.string().trim().min(1).max(24).optional(),
          initial: numeric,
          min: numeric,
          max: numeric,
          step: z.number().positive().max(1e9).optional(),
        })
      )
      .min(1)
      .max(6)
      .describe('Adjustable inputs. Use realistic bounds and an initial value within each range.'),
    calculations: z
      .array(
        z.strictObject({
          id: widgetKey,
          op: operation.describe(
            'at_least returns 1 if left is greater than or equal to right, otherwise 0.'
          ),
          left: operand,
          right: operand,
        })
      )
      .min(1)
      .max(16)
      .describe('Arithmetic in order. Later calculations can use earlier results.'),
    outputs: z
      .array(
        z.strictObject({
          ref: widgetKey,
          label: shortText,
          unit: z.string().trim().min(1).max(24).optional(),
          decimals: z.number().int().min(0).max(6).optional(),
        })
      )
      .min(1)
      .max(6)
      .describe('Results to display, each referring to a calculation ID.'),
  })
  .superRefine(({ inputs, calculations, outputs }, ctx) => {
    const known = new Set<string>()
    inputs.forEach((input, index) => {
      if (known.has(input.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['inputs', index, 'id'],
          message: 'IDs must be unique.',
        })
      }
      if (input.min >= input.max || input.initial < input.min || input.initial > input.max) {
        ctx.addIssue({
          code: 'custom',
          path: ['inputs', index],
          message: 'Require min < max and min <= initial <= max.',
        })
      }
      known.add(input.id)
    })
    const results = new Set<string>()
    calculations.forEach(({ id, left, right }, index) => {
      if (known.has(id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['calculations', index, 'id'],
          message: 'IDs must be unique.',
        })
      }
      for (const [side, value] of [
        ['left', left],
        ['right', right],
      ] as const) {
        if (typeof value === 'string' && !known.has(value)) {
          ctx.addIssue({
            code: 'custom',
            path: ['calculations', index, side],
            message: 'Refer to an input or an earlier calculation.',
          })
        }
      }
      known.add(id)
      results.add(id)
    })
    outputs.forEach(({ ref }, index) => {
      if (!results.has(ref)) {
        ctx.addIssue({
          code: 'custom',
          path: ['outputs', index, 'ref'],
          message: 'Refer to a calculation ID.',
        })
      }
    })
  })

/** Only validated arithmetic is compiled. Generated labels and names never enter executable code. */
export function calculationSurface({
  inputs,
  calculations,
  outputs,
}: z.infer<typeof calculationSchema>): Surface {
  const slots = new Map<string, string>()
  const nodes: SurfaceNode[] = []
  const state: SurfaceState = {}
  inputs.forEach(({ id, label, unit, initial, min, max, step }, index) => {
    const slot = 'input' + index
    slots.set(id, 'state.' + slot)
    state[slot] = initial
    nodes.push({
      id: slot,
      kind: 'field',
      control: 'range',
      label: unit ? label + ' (' + unit + ')' : label,
      bind: slot,
      min,
      max,
      step:
        step ??
        (Number.isInteger(initial) && Number.isInteger(min) && Number.isInteger(max)
          ? 1
          : (max - min) / 100),
    })
  })
  const expression = (value: number | string) =>
    typeof value === 'number' ? String(value) : slots.get(value)
  const program = ['function update(state) {']
  calculations.forEach(({ id, op, left, right }, index) => {
    const slot = 'calculation' + index
    program.push(
      'const ' +
        slot +
        ' = Number(' +
        expression(left) +
        ' ' +
        operators[op] +
        ' ' +
        expression(right) +
        ')'
    )
    slots.set(id, slot)
  })
  outputs.forEach(({ ref, label, unit, decimals }, index) => {
    const slot = 'output' + index
    const value = slots.get(ref)
    state[slot] = '—'
    program.push(
      'state.' +
        slot +
        ' = Number.isFinite(' +
        value +
        ') ? ' +
        value +
        '.toFixed(' +
        (decimals ?? 2) +
        ') : "—"'
    )
    nodes.push({ id: slot, kind: 'metric', label, value: { bind: slot }, unit })
  })
  program.push('return state', '}')
  return {
    type: 'surface',
    root: 'main',
    nodes: [{ id: 'main', kind: 'stack', children: nodes.map((node) => node.id) }, ...nodes],
    state,
    program: program.join('\n'),
  }
}
