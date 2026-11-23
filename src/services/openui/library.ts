import { library as thesysLibrary } from '@openuidev/intelligent-ui-library'
import { defineAction } from '@openuidev/react-lang'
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

let generatedPrompt: string | undefined

export const replyInstructions = () =>
  (generatedPrompt ??= replyLibrary.prompt({
    preamble:
      'Respond in the user’s language. Write a useful standalone Markdown answer. When a visual or local interaction materially helps, add an OpenUI Lang block to that answer. Follow the assistant’s identity, source and capability instructions for both text and UI.',
    inlineMode: true,
    bindings: true,
    toolCalls: false,
    additionalRules: [
      'Use a top-level openui-lang fence for each interactive region and close it before resuming Markdown. Use at most three regions. Put root = Col(...) first within each region.',
      'Simple questions and fixed calculations usually need only Markdown. Make comparisons with Table or Chart, calculations with inputs and reactive expressions, and walkthroughs with step state and buttons. Compose controls from the task, and use wrapping rows or responsive grids on phones.',
      'Use $variables, @Set, @Reset and the supplied functions for local interactions. Every control should change something visible; show valid defaults. Label follow-up buttons clearly: @ToAssistant fills the chat composer for the user to review and send.',
      'Use information from the conversation or sourced results and mark assumptions. Keep citation markers in the surrounding Markdown. Use Image only with a supplied or sourced image URL, and avoid inventing endpoints, media or local application capabilities.',
      'For MyCHU app operation or data access questions that the assistant must decline, use the required plain-text response.',
    ],
    examples: [
      'A quantity tool with an immediate result and repeatable defaults:\n\n' +
        'root = Col([Title("Workshop total"), count, Text("Total: " + @Round(30 + $qty * 12) + " yuan"), reset])\n' +
        '$qty = 3\ncount = Slider($qty, 1, 12, 1, "Participants")\n' +
        'reset = Button("Reset", @Reset($qty))',
    ],
  }))
