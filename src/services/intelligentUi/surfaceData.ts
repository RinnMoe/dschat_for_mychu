import * as z from 'zod'

export type SurfaceValue = string | number | boolean | null | SurfaceValue[] | SurfaceState
export type SurfaceState = { [key: string]: SurfaceValue }
export const surfaceKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,39}$/)
const blockedKeys = new Set(['constructor', 'prototype', '__proto__'])

export const stateKey = surfaceKey.refine((key) => !blockedKeys.has(key))
export const eventValue = z.union([z.string().max(1600), z.number(), z.boolean(), z.null()])

// Iterative validation also bounds the cost of reading old or imported model output.
function boundedJson(value: unknown): value is SurfaceValue {
  const queue = [{ value, depth: 0 }]
  let visited = 0
  while (queue.length) {
    const item = queue.pop()
    if (!item) {
      return false
    }
    if (++visited > 6000 || item.depth > 8) {
      return false
    }
    const current = item.value
    if (current === null || typeof current === 'boolean') {
      continue
    }
    if (typeof current === 'string') {
      if (current.length > 1600) {
        return false
      }
      continue
    }
    if (typeof current === 'number') {
      if (!Number.isFinite(current) || Math.abs(current) > 1e15) {
        return false
      }
      continue
    }
    if (typeof current !== 'object') {
      return false
    }
    if (Array.isArray(current)) {
      if (current.length > 160) {
        return false
      }
      queue.push(...current.map((child: unknown) => ({ value: child, depth: item.depth + 1 })))
    } else {
      const entries = Object.entries(current)
      if (entries.length > 80 || entries.some(([key]) => !stateKey.safeParse(key).success)) {
        return false
      }
      queue.push(...entries.map(([, child]) => ({ value: child, depth: item.depth + 1 })))
    }
  }
  return true
}

export const surfaceStateSchema = z.custom<SurfaceState>(
  (value) =>
    typeof value === 'object' && value !== null && !Array.isArray(value) && boundedJson(value)
)
export const readBinding = (state: SurfaceState, key: string): SurfaceValue | undefined =>
  Object.hasOwn(state, key) ? state[key] : undefined

export function displayValue(value: SurfaceValue | undefined): string {
  return value === undefined || value === null
    ? ''
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)
}
