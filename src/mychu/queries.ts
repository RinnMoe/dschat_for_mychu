import type { ClientTool } from '../services/api/types.js'
import { hostConfig } from './host.js'

type Query = {
  schema: ClientTool
  title: string
  icon: string
}

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

// Native code owns the allowlist and revalidates arguments at execution time.
// Never forward display metadata or an arbitrary bridge method to the model.
export function hostQueries(): Query[] {
  const config = hostConfig()
  if (!config.embedded || config.bridgeMode !== 'full' || !Array.isArray(config.queries)) {
    return []
  }
  const queries = new Map<string, Query>()
  for (const item of config.queries) {
    if (!record(item)) {
      continue
    }
    const { name, title, icon, description, input_schema } = item
    if (
      typeof name !== 'string' ||
      !/^mychu_[a-z0-9_]{1,58}$/.test(name) ||
      name.startsWith('mychu_feedback_') ||
      queries.has(name) ||
      typeof title !== 'string' ||
      !title ||
      typeof description !== 'string' ||
      !record(input_schema) ||
      input_schema.type !== 'object' ||
      !record(input_schema.properties) ||
      input_schema.additionalProperties !== false
    ) {
      continue
    }
    queries.set(name, {
      schema: { name, description, input_schema },
      title,
      icon: typeof icon === 'string' ? icon : 'search',
    })
  }
  return [...queries.values()]
}

export const hostQuery = (name: string) => hostQueries().find((q) => q.schema.name === name)
