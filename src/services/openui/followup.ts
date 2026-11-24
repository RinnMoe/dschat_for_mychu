import type { ElementNode } from '@openuidev/react-lang'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The renderer reports bindings by key. Recover control labels from the parsed program. */
export const openUiFieldLabels = (root: ElementNode | null): Map<string, string> => {
  const labels = new Map<string, string>()
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit)
    } else if (isRecord(value) && value.type === 'element' && isRecord(value.props)) {
      const { label, checked, value: binding, seconds } = value.props
      if (typeof label === 'string' && label.trim()) {
        const field = binding ?? checked ?? seconds
        if (isRecord(field) && field.k === 'StateRef' && typeof field.n === 'string') {
          labels.set(field.n, label.trim())
        }
        if (typeof value.statementId === 'string') {
          labels.set(value.statementId, label.trim())
        }
      }
      Object.values(value.props).forEach(visit)
    }
  }
  visit(root)
  return labels
}

type DraftLabels = { yes: string; no: string; separator: string; join: string }

export const formatOpenUiFollowup = (
  message: string,
  state: unknown,
  fields: ReadonlyMap<string, string>,
  labels: DraftLabels
): string => {
  const labelFor = (key: string) =>
    fields.get(key) ??
    key
      .replace(/^\$/, '')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')

  const formatValue = (value: unknown): string => {
    if (typeof value === 'boolean') {
      return value ? labels.yes : labels.no
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value)
    }
    if (typeof value === 'string') {
      return value.trim()
    }
    if (Array.isArray(value)) {
      return value.map(formatValue).filter(Boolean).join(labels.join)
    }
    if (isRecord(value)) {
      if (typeof value.componentType === 'string' && Object.hasOwn(value, 'value')) {
        return formatValue(value.value)
      }
      return Object.entries(value)
        .map(([key, field]) => {
          const formatted = formatValue(field)
          return formatted ? labelFor(key) + labels.separator + formatted : ''
        })
        .filter(Boolean)
        .join(labels.join)
    }
    return ''
  }

  const values = formatValue(state)
  return [message.trim(), values].filter(Boolean).join('\n')
}
