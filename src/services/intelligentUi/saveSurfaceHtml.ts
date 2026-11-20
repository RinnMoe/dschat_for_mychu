import { saveBlob } from '../../mychu/files.js'
import { snapshotMaterialTheme } from '../../app/materialTheme.js'
import type { OpenGenUIContent } from './schema.js'
import type { Surface } from './surfaceSchema.js'

const payloadMarker = '<!--MYCHU_SURFACE_DATA-->'
let templateRequest: Promise<string> | undefined

async function portableTemplate() {
  if (!templateRequest) {
    templateRequest = fetch(new URL('./intelligent-ui-portable-template.html', document.baseURI))
      .then((response) => {
        if (!response.ok) {
          throw new Error('portable runtime unavailable')
        }
        return response.text()
      })
      .then((html) => {
        if (!html.includes(payloadMarker)) {
          throw new Error('invalid portable runtime')
        }
        return html
      })
      .catch((error: unknown) => {
        templateRequest = undefined
        throw error
      })
  }
  return templateRequest
}

export async function saveIntelligentUiHtml(
  title: string,
  summary: string,
  dataSpec: Surface | OpenGenUIContent
) {
  const template = await portableTemplate()
  // Keep model data inert even if it contains an HTML end tag.
  const json = JSON.stringify({
    title,
    summary,
    data: dataSpec,
    theme: document.body.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light',
    colors: snapshotMaterialTheme(),
  }).replaceAll('<', '\\u003c')
  const data = '<script id="mychu-surface-data" type="application/json">' + json + '</script>'
  const html = template.replace(payloadMarker, () => data)
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const name = (title.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) || 'Intelligent-UI') + '.html'
  if (await saveBlob(blob, name)) {
    return
  }
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}
