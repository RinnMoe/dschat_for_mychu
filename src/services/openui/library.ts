import {
  additionalRules,
  examples,
  library as thesysLibrary,
} from '@openuidev/intelligent-ui-library'
import { createParser, defineAction, type ParseResult } from '@openuidev/react-lang'
import { z } from 'zod'

const copy = defineAction({
  name: 'CopyToClipboard',
  description: 'Copy the shown value when the user presses a clearly labeled button.',
  params: z.object({ text: z.string().max(8000) }),
})

export const replyLibrary = thesysLibrary.extend({
  components: { remove: ['HtmlView', 'YouTube'] },
  actions: { add: [copy] },
})

const answerFormat = [
  'Choose the answer format before writing. Default to ordinary Markdown and start with the answer in the user’s language.',
  'Use Markdown for a single fact, name lookup, translation, definition, fixed calculation, or explanation that is clear in prose. For a short answer, omit a heading that repeats the question. Follow an explicit request for text only.',
  'Use OpenUI when the user requests a visual or interactive tool, or when a diagram, chart, comparison, adjustable inputs, or a step-by-step demonstration materially helps them understand or make a decision. They do not need to ask for OpenUI by name.',
  'The OpenUI syntax, examples, and verification below apply only when you choose to generate a UI.',
].join('\n')

// Keep upstream composition guidance, with the trigger scoped to tasks that benefit from a tool.
const rules = additionalRules.map((rule) =>
  rule
    .replace(/; HtmlView only[^.]*\.$/, '.')
    .replace(
      /^Answer with a working tool whenever the request involves [^:]+:/,
      'When a working tool would help the user explore or change the result:'
    )
)

const hostRules = [
  'Follow the assistant identity, language, campus source checks, and capability limits for both text and UI. For MyCHU operation or data access questions, return the exact plain-text response required by the system instructions.',
  'Use verified sources for university policies, notices, and deadlines. Do not assume missing campus facts, course schedules, or personal data. Use an explicitly labeled example when only illustrative values are available.',
  'When using DeepSeek search or link reading, finish collecting sources before starting the final OpenUI program.',
]

const prompts = new Map<boolean, string>()

export const replyInstructions = (legacyInline = false) => {
  const cached = prompts.get(legacyInline)
  if (cached) {
    return cached
  }
  const prompt = replyLibrary.prompt({
    preamble: answerFormat,
    // Keep the format of an in-progress reply created before full-document output was introduced.
    inlineMode: legacyInline,
    bindings: true,
    toolCalls: false,
    additionalRules: [
      ...rules,
      ...hostRules,
      ...(legacyInline
        ? [
            'Continue the existing Markdown and top-level openui-lang fences, using at most three regions in the reply.',
          ]
        : [
            'For an OpenUI answer, begin with root = Col(...) and put prose and formulas in Text and Math. For a Markdown answer, write the Markdown directly, with no OpenUI wrapper. When completing an unfinished answer, continue its existing format.',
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
