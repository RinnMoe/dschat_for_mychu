import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export async function resolve(specifier, context, nextResolve) {
  if (
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    specifier.endsWith('.js') &&
    context.parentURL?.startsWith('file://')
  ) {
    const candidate = new URL(specifier.replace(/\.js$/, '.ts'), context.parentURL)
    if (existsSync(fileURLToPath(candidate))) {
      return nextResolve(candidate.href, context)
    }
    const tsxCandidate = new URL(specifier.replace(/\.js$/, '.tsx'), context.parentURL)
    if (existsSync(fileURLToPath(tsxCandidate))) {
      return nextResolve(tsxCandidate.href, context)
    }
  }
  return nextResolve(specifier, context)
}
