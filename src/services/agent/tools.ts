import type { ClientTool } from '../api/types.js'
import { readUserIdentity, writeUserIdentity } from './userIdentity.js'

export const COMPOSE_OPENUI_TOOL_NAME = 'compose_openui'

export type AgentToolExecutionContext = {
  signal: AbortSignal
  sessionId: string
  stepIndex: number
}

export type AgentToolResult = {
  status: 'ok' | 'error'
  output: Record<string, unknown>
}

export type AgentToolDefinition = {
  schema: ClientTool
  execute: (
    input: Record<string, unknown>,
    context: AgentToolExecutionContext
  ) => Promise<AgentToolResult> | AgentToolResult
}

const MAX_EXPRESSION_LENGTH = 500
const MAX_PARSER_DEPTH = 32
const MAX_PLAN_STEPS = 12

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '%' | '^' }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' }

const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
}

const MATH_FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: (x) => {
    if (x < 0) {
      throw new Error('Square root of negative number')
    }
    return Math.sqrt(x)
  },
  abs: (x) => Math.abs(x),
  round: (x, digits = 0) => {
    const scale = 10 ** Math.trunc(digits)
    return Math.round(x * scale) / scale
  },
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  ln: (x) => {
    if (x <= 0) {
      throw new Error('Logarithm domain error')
    }
    return Math.log(x)
  },
  log: (x) => {
    if (x <= 0) {
      throw new Error('Logarithm domain error')
    }
    return Math.log10(x)
  },
  log10: (x) => {
    if (x <= 0) {
      throw new Error('Logarithm domain error')
    }
    return Math.log10(x)
  },
  exp: (x) => Math.exp(x),
  pow: (a, b) => a ** b,
  min: (...args) => {
    if (args.length === 0) {
      throw new Error('min requires at least 1 argument')
    }
    return Math.min(...args)
  },
  max: (...args) => {
    if (args.length === 0) {
      throw new Error('max requires at least 1 argument')
    }
    return Math.max(...args)
  },
}

const FUNCTION_ARITY: Record<string, [number, number]> = {
  sqrt: [1, 1],
  abs: [1, 1],
  round: [1, 2],
  floor: [1, 1],
  ceil: [1, 1],
  sin: [1, 1],
  cos: [1, 1],
  tan: [1, 1],
  ln: [1, 1],
  log: [1, 1],
  log10: [1, 1],
  exp: [1, 1],
  pow: [2, 2],
  min: [1, 16],
  max: [1, 16],
}

const tokenizeExpression = (source: string): Token[] => {
  const tokens: Token[] = []
  let index = 0
  while (index < source.length) {
    const ch = source[index]
    if (/\s/.test(ch)) {
      index += 1
      continue
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(source[index + 1] ?? ''))) {
      const match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(index))
      if (!match) {
        throw new Error(`Invalid number at position ${index}`)
      }
      const value = Number(match[0])
      if (!Number.isFinite(value)) {
        throw new Error(`Number out of range: ${match[0]}`)
      }
      tokens.push({ type: 'number', value })
      index += match[0].length
      continue
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const match = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(source.slice(index))
      if (!match) {
        throw new Error(`Invalid identifier at position ${index}`)
      }
      tokens.push({ type: 'ident', value: match[0].toLowerCase() })
      index += match[0].length
      continue
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '^') {
      tokens.push({ type: 'op', value: ch })
      index += 1
      continue
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' })
      index += 1
      continue
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' })
      index += 1
      continue
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' })
      index += 1
      continue
    }
    throw new Error(`Unsupported character "${ch}" in expression`)
  }
  return tokens
}

/**
 * 安全递归下降算术求值器（不依赖 eval / new Function，满足 WebView CSP）。
 */
export const evaluateMathExpression = (expression: string): number => {
  const trimmed = expression.trim()
  if (!trimmed || trimmed.length > MAX_EXPRESSION_LENGTH) {
    throw new Error('Expression must be a non-empty string within 500 characters')
  }
  const tokens = tokenizeExpression(trimmed)
  let pos = 0

  const peek = () => tokens[pos]
  const consume = () => tokens[pos++]

  const parseExpr = (depth: number): number => {
    if (depth > MAX_PARSER_DEPTH) {
      throw new Error('Expression too deeply nested')
    }
    let left = parseTerm(depth + 1)
    while (true) {
      const next = peek()
      if (next?.type !== 'op' || (next.value !== '+' && next.value !== '-')) {
        return left
      }
      consume()
      const right = parseTerm(depth + 1)
      left = next.value === '+' ? left + right : left - right
    }
  }

  const parseTerm = (depth: number): number => {
    if (depth > MAX_PARSER_DEPTH) {
      throw new Error('Expression too deeply nested')
    }
    let left = parseUnary(depth + 1)
    while (true) {
      const next = peek()
      if (next?.type !== 'op' || (next.value !== '*' && next.value !== '/' && next.value !== '%')) {
        return left
      }
      consume()
      const right = parseUnary(depth + 1)
      if ((next.value === '/' || next.value === '%') && right === 0) {
        throw new Error('Division by zero')
      }
      left = next.value === '*' ? left * right : next.value === '/' ? left / right : left % right
    }
  }

  const parseUnary = (depth: number): number => {
    if (depth > MAX_PARSER_DEPTH) {
      throw new Error('Expression too deeply nested')
    }
    const next = peek()
    if (next?.type === 'op' && (next.value === '+' || next.value === '-')) {
      consume()
      const value = parseUnary(depth + 1)
      return next.value === '+' ? value : -value
    }
    return parsePower(depth + 1)
  }

  const parsePower = (depth: number): number => {
    if (depth > MAX_PARSER_DEPTH) {
      throw new Error('Expression too deeply nested')
    }
    const base = parsePrimary(depth + 1)
    const next = peek()
    if (next?.type === 'op' && next.value === '^') {
      consume()
      const exponent = parseUnary(depth + 1)
      return base ** exponent
    }
    return base
  }

  const parsePrimary = (depth: number): number => {
    if (depth > MAX_PARSER_DEPTH) {
      throw new Error('Expression too deeply nested')
    }
    const next = consume()
    if (!next) {
      throw new Error('Unexpected end of expression')
    }
    if (next.type === 'number') {
      return next.value
    }
    if (next.type === 'lparen') {
      const value = parseExpr(depth + 1)
      if (consume()?.type !== 'rparen') {
        throw new Error('Expected closing parenthesis')
      }
      return value
    }
    if (next.type === 'ident') {
      if (peek()?.type === 'lparen') {
        const fn = MATH_FUNCTIONS[next.value]
        const arity = FUNCTION_ARITY[next.value]
        if (!fn || !arity) {
          throw new Error(`Unknown function: ${next.value}`)
        }
        consume()
        const args: number[] = []
        if (peek()?.type !== 'rparen') {
          args.push(parseExpr(depth + 1))
          while (peek()?.type === 'comma') {
            consume()
            args.push(parseExpr(depth + 1))
          }
        }
        if (consume()?.type !== 'rparen') {
          throw new Error(`Expected closing parenthesis after ${next.value}()`)
        }
        if (args.length < arity[0] || args.length > arity[1]) {
          throw new Error(`Function ${next.value} expects ${arity[0]}..${arity[1]} arguments`)
        }
        return fn(...args)
      }
      if (Object.hasOwn(MATH_CONSTANTS, next.value)) {
        return MATH_CONSTANTS[next.value]
      }
      throw new Error(`Unknown identifier: ${next.value}`)
    }
    throw new Error('Unexpected token in expression')
  }

  const result = parseExpr(0)
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing tokens in expression')
  }
  if (!Number.isFinite(result)) {
    throw new Error('Result is not finite')
  }
  return result
}

const pad2 = (value: number) => String(value).padStart(2, '0')

const formatLocalDate = (date: Date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`

const formatLocalTime = (date: Date) =>
  `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`

const parseCalendarDate = (value: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }
  return date
}

const getCurrentTimeTool: AgentToolDefinition = {
  schema: {
    name: 'get_current_time',
    description:
      'Get the current local date, time, weekday, and timezone, optionally computing an offset date or days until a target YYYY-MM-DD date.',
    input_schema: {
      type: 'object',
      properties: {
        offset_days: {
          type: 'integer',
          description: 'Optional day offset from today (positive for future, negative for past).',
        },
        target_date: {
          type: 'string',
          description: 'Optional target calendar date in YYYY-MM-DD format to compute day delta.',
        },
      },
      additionalProperties: false,
    },
  },
  execute: (input) => {
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(now)
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local'
    const output: Record<string, unknown> = {
      iso: now.toISOString(),
      localDate: formatLocalDate(now),
      localTime: formatLocalTime(now),
      weekday,
      timezone,
    }
    if (input.offset_days !== undefined) {
      if (
        typeof input.offset_days !== 'number' ||
        !Number.isInteger(input.offset_days) ||
        Math.abs(input.offset_days) > 36500
      ) {
        return { status: 'error', output: { error: 'offset_days must be an integer within ±36500' } }
      }
      const shifted = new Date(today)
      shifted.setDate(shifted.getDate() + input.offset_days)
      output.offsetDays = input.offset_days
      output.offsetDate = formatLocalDate(shifted)
      output.offsetWeekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(shifted)
    }
    if (input.target_date !== undefined) {
      if (typeof input.target_date !== 'string') {
        return { status: 'error', output: { error: 'target_date must be YYYY-MM-DD' } }
      }
      const target = parseCalendarDate(input.target_date)
      if (!target) {
        return { status: 'error', output: { error: `Invalid target_date: ${input.target_date}` } }
      }
      const msPerDay = 24 * 60 * 60 * 1000
      output.targetDate = formatLocalDate(target)
      output.targetWeekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(target)
      output.daysUntilTarget = Math.round((target.getTime() - today.getTime()) / msPerDay)
    }
    return { status: 'ok', output }
  },
}

const calculateTool: AgentToolDefinition = {
  schema: {
    name: 'calculate',
    description:
      'Evaluate a mathematical expression safely (+, -, *, /, %, ^, parentheses, pi, e, sqrt, abs, round, floor, ceil, sin, cos, tan, log, log10, ln, exp, pow, min, max).',
    input_schema: {
      type: 'object',
      properties: {
        expression: {
          type: 'string',
          description: 'Arithmetic or scientific math expression to evaluate.',
        },
        precision: {
          type: 'integer',
          description: 'Optional decimal places (0-12) for rounding the result.',
        },
      },
      required: ['expression'],
      additionalProperties: false,
    },
  },
  execute: (input) => {
    if (typeof input.expression !== 'string' || !input.expression.trim()) {
      return { status: 'error', output: { error: 'expression must be a non-empty string' } }
    }
    let precision: number | undefined
    if (input.precision !== undefined) {
      if (
        typeof input.precision !== 'number' ||
        !Number.isInteger(input.precision) ||
        input.precision < 0 ||
        input.precision > 12
      ) {
        return { status: 'error', output: { error: 'precision must be an integer between 0 and 12' } }
      }
      precision = input.precision
    }
    try {
      const raw = evaluateMathExpression(input.expression)
      const value = precision !== undefined ? Number(raw.toFixed(precision)) : raw
      const formatted =
        precision !== undefined
          ? value.toFixed(precision)
          : String(Number(value.toPrecision(12)))
      return {
        status: 'ok',
        output: {
          expression: input.expression.trim(),
          result: value,
          formatted,
        },
      }
    } catch (error) {
      return {
        status: 'error',
        output: { error: error instanceof Error ? error.message : String(error) },
      }
    }
  },
}

const planStepsTool: AgentToolDefinition = {
  schema: {
    name: 'plan_steps',
    description:
      'Record or update a structured multi-step plan checklist for complex tasks so the user can see execution progress.',
    input_schema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'Optional brief goal summary.' },
        steps: {
          type: 'array',
          description: 'Ordered checklist of steps (1-12 items).',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              status: { type: 'string', enum: ['pending', 'in_progress', 'done'] },
            },
            required: ['title'],
          },
        },
      },
      required: ['steps'],
      additionalProperties: false,
    },
  },
  execute: (input) => {
    if (!Array.isArray(input.steps) || input.steps.length === 0) {
      return { status: 'error', output: { error: 'steps must be a non-empty array' } }
    }
    const normalizedSteps: { title: string; status: 'pending' | 'in_progress' | 'done' }[] = []
    for (const item of input.steps.slice(0, MAX_PLAN_STEPS)) {
      if (item === null || typeof item !== 'object' || Array.isArray(item)) {
        return { status: 'error', output: { error: 'each step must be an object' } }
      }
      const record = item as Record<string, unknown>
      const title = typeof record.title === 'string' ? record.title.trim() : ''
      if (!title) {
        return { status: 'error', output: { error: 'each step requires a non-empty title' } }
      }
      const status =
        record.status === 'in_progress' || record.status === 'done' ? record.status : 'pending'
      normalizedSteps.push({ title, status })
    }
    const summary = typeof input.summary === 'string' ? input.summary.trim() : undefined
    return {
      status: 'ok',
      output: {
        ...(summary ? { summary } : {}),
        steps: normalizedSteps,
      },
    }
  },
}

const userIdentityTool: AgentToolDefinition = {
  schema: {
    name: 'user_identity',
    description:
      'Read or update stored user identity and background info (school, role, preferred form of address, region, campus, college, major, grade, notes). Note: writing/updating is currently disabled (read-only).',
    input_schema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['read', 'update'],
          description: 'Defaults to "read". "update" is currently disabled.',
        },
        fields: {
          type: 'object',
          description: 'Fields to update when action is "update".',
          properties: {
            school: { type: ['string', 'null'] },
            role: { type: ['string', 'null'] },
            addressAs: { type: ['string', 'null'] },
            region: { type: ['string', 'null'] },
            campus: { type: ['string', 'null'] },
            college: { type: ['string', 'null'] },
            major: { type: ['string', 'null'] },
            grade: { type: ['string', 'null'] },
            notes: { type: 'array', items: { type: 'string' } },
          },
          additionalProperties: false,
        },
        clear_fields: {
          type: 'array',
          description: 'Optional field names to clear when action is "update".',
          items: { type: 'string' },
        },
      },
      additionalProperties: false,
    },
  },
  execute: (input) => {
    const action = input.action === undefined ? 'read' : input.action
    if (action === 'read') {
      const { profile, writeEnabled } = readUserIdentity()
      return {
        status: 'ok',
        output: {
          action: 'read',
          writeEnabled,
          identity: profile,
        },
      }
    }
    if (action === 'update') {
      const fields =
        input.fields !== null && typeof input.fields === 'object' && !Array.isArray(input.fields)
          ? (input.fields as Record<string, unknown>)
          : {}
      const clearFields = Array.isArray(input.clear_fields)
        ? input.clear_fields.filter((item): item is string => typeof item === 'string')
        : undefined
      const result = writeUserIdentity(fields, clearFields)
      if (!result.ok) {
        return {
          status: 'error',
          output: {
            action: 'update',
            writeEnabled: false,
            disabled: Boolean(result.disabled),
            error: result.error,
          },
        }
      }
      return {
        status: 'ok',
        output: {
          action: 'update',
          writeEnabled: true,
          identity: result.profile,
        },
      }
    }
    return {
      status: 'error',
      output: { error: 'action must be "read" or "update"' },
    }
  },
}

const composeOpenUiTool: AgentToolDefinition = {
  schema: {
    name: COMPOSE_OPENUI_TOOL_NAME,
    description:
      'Generate and stream a standalone OpenUI interactive widget, chart, SVG diagram, calculator, or structured visual panel after writing your concise Markdown answer. Do NOT call for ordinary prose replies or capability refusals.',
    input_schema: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'Optional short title describing the interactive component.',
        },
        instructions: {
          type: 'string',
          description: 'UI design specification: layout, interactive controls, charts, or diagram details to render.',
        },
        data: {
          type: 'string',
          description: 'Optional verified facts, datasets, formulas, or values to embed in the UI.',
        },
      },
      required: ['instructions'],
      additionalProperties: false,
    },
  },
  execute: () => ({
    status: 'error',
    output: { error: 'compose_openui must be handled by the streaming OpenUI worker' },
  }),
}

const REGISTERED_TOOLS: AgentToolDefinition[] = [
  userIdentityTool,
  getCurrentTimeTool,
  calculateTool,
  planStepsTool,
  composeOpenUiTool,
]

const TOOL_MAP = new Map<string, AgentToolDefinition>(
  REGISTERED_TOOLS.map((tool) => [tool.schema.name, tool])
)

export const clientToolSchemas = (): ClientTool[] => REGISTERED_TOOLS.map((tool) => tool.schema)

export const executeClientTool = async (
  name: string,
  input: Record<string, unknown>,
  context: AgentToolExecutionContext
): Promise<AgentToolResult> => {
  if (context.signal.aborted) {
    return { status: 'error', output: { error: 'Aborted' } }
  }
  const definition = TOOL_MAP.get(name)
  if (!definition) {
    return { status: 'error', output: { error: `Unknown tool: ${name}` } }
  }
  try {
    return await definition.execute(input, context)
  } catch (error) {
    return {
      status: 'error',
      output: { error: error instanceof Error ? error.message : String(error) },
    }
  }
}
