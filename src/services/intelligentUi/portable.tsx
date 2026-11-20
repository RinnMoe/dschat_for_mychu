import { createRoot } from 'react-dom/client'
import * as z from 'zod'
import { setupTheme } from '../../app/theme.js'
import { Surface } from '../../components/intelligentUi/Surface.js'
import { OpenWidget } from '../../components/intelligentUi/OpenWidget.js'
import { surfaceSchema } from './surfaceSchema.js'
import { MAX_WIDGET_SIZE, type OpenGenUIContent } from './schema.js'
import styles from '../../components/intelligentUi/IntelligentUi.module.css'
import '../../app/theme.css'

const completedMarkup = z.strictObject({
  css: z.string().max(MAX_WIDGET_SIZE),
  cssComplete: z.boolean(),
  html: z.array(z.string().max(MAX_WIDGET_SIZE)).min(1).max(64),
  htmlComplete: z.literal(true),
  generating: z.literal(false),
  jsFunctions: z.string().max(MAX_WIDGET_SIZE).optional(),
}) satisfies z.ZodType<OpenGenUIContent>

const dataElement = document.getElementById('mychu-surface-data')
const app = document.getElementById('mychu-surface')
const frame = document.getElementById('mychu-portable-frame')
if (dataElement?.textContent && app && frame?.textContent) {
  const source: unknown = JSON.parse(dataElement.textContent)
  const frameSource = z.string().parse(JSON.parse(frame.textContent))
  const result = z
    .strictObject({
      title: z.string(),
      summary: z.string(),
      theme: z.enum(['light', 'dark']).optional(),
      colors: z.record(z.string(), z.string().max(80)).optional(),
      data: z.union([surfaceSchema, completedMarkup]),
    })
    .safeParse(source)
  if (result.success) {
    const { title, summary, data, theme, colors } = result.data
    setupTheme(theme ? { theme, colors } : undefined)
    document.documentElement.lang = navigator.language
    document.title = title
    app.classList.add(styles.themeScope)
    createRoot(app).render(
      <>
        <h1>{title}</h1>
        {'type' in data ? (
          <Surface title={title} summary={summary} widget={data} complete portable />
        ) : (
          <OpenWidget content={data} title={title} summary={summary} portableFrame={frameSource} />
        )}
      </>
    )
  }
}
