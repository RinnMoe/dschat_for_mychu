import type { Locale } from '../services/settings.js'

type WelcomeMessageOverrides = {
  alternatives?: readonly string[]
  /** Device-local calendar dates in YYYY-MM-DD format. */
  byDate?: Readonly<Record<string, string>>
}

export const welcomeMessageOverrides: Record<Locale, WelcomeMessageOverrides> = {
  'zh-CN': {},
  'en-US': {},
}

export const selectWelcomeMessage = (
  defaultMessage: string,
  { alternatives, byDate }: WelcomeMessageOverrides,
  now = new Date(),
  random = Math.random
): string => {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  const scheduled = byDate?.[`${now.getFullYear()}-${month}-${day}`]
  if (scheduled !== undefined) {
    return scheduled
  }
  if (!alternatives?.length) {
    return defaultMessage
  }
  const index = Math.floor(random() * (alternatives.length + 1))
  return index === 0 ? defaultMessage : alternatives[index - 1]
}
