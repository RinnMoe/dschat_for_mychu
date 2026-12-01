import { Hct, argbFromHex, hexFromArgb } from '@material/material-color-utilities'
import {
  additionalRules,
  examples,
  library as thesysLibrary,
} from '@openuidev/intelligent-ui-library'
import { createParser, defineAction, type ParseResult } from '@openuidev/react-lang'
import { createContext, createElement, useContext } from 'react'
import { z } from 'zod'

export const OpenUiDarkMode = createContext(false)

function darkPaint(value: unknown, role: 'area' | 'line' | 'label') {
  // Upstream resolves semantic colors itself. Adapt only literal hex colors.
  if (typeof value !== 'string' || !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) {
    return value
  }
  const color = Hct.fromInt(argbFromHex(value))
  let tone = color.tone
  if (role === 'area' && tone >= 76 && color.chroma < 32) {
    tone = 34 + (tone - 76) * 0.4
  } else if (role !== 'area') {
    tone = Math.max(tone, role === 'label' ? 82 : 66)
  }
  return tone === color.tone ? value : hexFromArgb(Hct.from(color.hue, color.chroma, tone).toInt())
}

const shapeNames = ['Circle', 'Ellipse', 'Rect', 'Line', 'Path', 'Polyline', 'Polygon', 'SvgText']

const darkDiagramComponents = shapeNames.map((name) => {
  const definition = thesysLibrary.components[name]
  const Shape = definition.component
  return {
    ...definition,
    component: function ThemedShape(args: Parameters<typeof Shape>[0]) {
      const dark = useContext(OpenUiDarkMode)
      if (!dark) {
        return createElement(Shape, args)
      }
      const { props } = args
      return createElement(Shape, {
        ...args,
        props: {
          ...props,
          fill: darkPaint(props.fill, name === 'SvgText' ? 'label' : 'area'),
          stroke: darkPaint(props.stroke, 'line'),
        },
      })
    },
  }
})

const copy = defineAction({
  name: 'CopyToClipboard',
  description: 'Copy the shown value when the user presses a clearly labeled button.',
  params: z.object({ text: z.string().max(8000) }),
})

export const replyLibrary = thesysLibrary.extend({
  components: { remove: ['HtmlView', 'YouTube'], override: darkDiagramComponents },
  actions: { add: [copy] },
})

const legacyAnswerFormat = [
  'Choose the answer format before writing. Default to ordinary Markdown and start with the answer in the user’s language.',
  'Use Markdown for a single fact, name lookup, translation, definition, fixed calculation, or explanation that is clear in prose. For a short answer, omit a heading that repeats the question. Follow an explicit request for text only.',
  'Use OpenUI when the user requests a visual or interactive tool, or when a diagram, chart, comparison, adjustable inputs, or a step-by-step demonstration materially helps them understand or make a decision. They do not need to ask for OpenUI by name.',
  'The OpenUI syntax, examples, and verification below apply only when you choose to generate a UI.',
].join('\n')

const documentAnswerFormat =
  'Each new reply must be a single valid OpenUI Lang program. When continuing an unfinished reply, append to the format already present in the assistant prefix, including plain Markdown.'

const rules = additionalRules.map((rule) => rule.replace(/; HtmlView only[^.]*\.$/, '.'))
const legacyRules = rules.map((rule) =>
  rule.replace(
    /^Answer with a working tool whenever the request involves [^:]+:/,
    'When a working tool would help the user explore or change the result:'
  )
)

const hostRules = [
  'Follow the assistant identity, language, campus source checks, and capability limits for both text and UI.',
  'Use verified sources for university policies, notices, and deadlines. Do not assume missing campus facts, course schedules, or personal data. Use an explicitly labeled example when only illustrative values are available.',
  'When using DeepSeek search or link reading, finish collecting sources before starting the final OpenUI program.',
  'Make Svg diagrams readable in both light and dark mode. Use surface or chart colors with low opacity for large fills, and ink or a chart color at full opacity for labels and outlines. Keep labels clear of dense lines and shapes.',
]

const prompts = new Map<boolean, string>()
let workerPromptCache: string | undefined

export const openUiWorkerInstructions = (): string => {
  if (workerPromptCache) {
    return workerPromptCache
  }
  const workerPreamble =
    'You are a dedicated OpenUI Lang UI generator. Output ONLY a single valid OpenUI Lang program starting with root = Col(...) on the first line, based strictly on the provided UI specification and verified data. Never output prose or Markdown fences outside the program.'
  const workerRules = [
    'Make Svg diagrams readable in both light and dark mode. Use surface or chart colors with low opacity for large fills, and ink or a chart color at full opacity for labels and outlines. Keep labels clear of dense lines and shapes.',
    'Start your response with root = Col(...) on the first line. Put all content inside the program, with no prose or Markdown fences around it.',
    'Never fabricate facts, dates, or numerical data beyond the provided UI specification and context; clearly label any illustrative defaults.',
  ]
  workerPromptCache = replyLibrary.prompt({
    preamble: workerPreamble,
    inlineMode: false,
    bindings: true,
    toolCalls: false,
    additionalRules: [...rules, ...workerRules],
    examples,
  })
  return workerPromptCache
}

export const replyInstructions = (legacyInline = false) => {
  const cached = prompts.get(legacyInline)
  if (cached) {
    return cached
  }
  const prompt = replyLibrary.prompt({
    // Keep the format of an in-progress reply created before full-document output was introduced.
    preamble: legacyInline ? legacyAnswerFormat : documentAnswerFormat,
    inlineMode: legacyInline,
    bindings: true,
    toolCalls: false,
    additionalRules: [
      ...(legacyInline ? legacyRules : rules),
      ...hostRules,
      ...(legacyInline
        ? [
            'Continue the existing Markdown and top-level openui-lang fences, using at most three regions in the reply.',
            'For MyCHU operation or data access questions, return the exact plain-text response required by the system instructions.',
          ]
        : [
            'Start each new reply with root = Col(...) on the first line. Put all content inside the program, with no prose or Markdown fences around it.',
            'For an ordinary text answer or a request for text only, use Markdown(...) inside root. Omit a title that repeats the question. Use Text for short passages alongside other components and Math for displayed formulas.',
            'For MyCHU operation or data access questions, put the exact response required by the system instructions in a single Markdown(...) component with no additional content.',
          ]),
    ],
    examples,
  })
  prompts.set(legacyInline, prompt)
  return prompt
}

export const openUiIssue = (result: ParseResult | null) => {
  if (!result || (!result.root && !result.rootExpression)) {
    return 'structure'
  }
  if (result.queryStatements.length || result.mutationStatements.length) {
    return 'tool'
  }
  if (result.meta.incomplete) {
    return 'incomplete'
  }
  if (result.meta.unresolved.length) {
    return 'reference'
  }
  return result.meta.errors.some((entry) => entry.severity !== 'warning') ? 'schema' : null
}

export const hasOpenUiPreview = (result: ParseResult) => {
  const children: unknown = result.root?.props.children
  return (
    Array.isArray(children) &&
    children.some(
      (child) => child?.type === 'element' && Object.hasOwn(replyLibrary.components, child.typeName)
    )
  )
}

export const openUiProgramIssue = (program: string) =>
  openUiIssue(createParser(replyLibrary.toJSONSchema(), replyLibrary.root).parse(program))
