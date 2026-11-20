import DOMPurify from 'dompurify'
import { Idiomorph } from 'idiomorph'
import { FRAME_CONNECT, type FrameEvent, type FrameUpdate } from './frameMessages.js'
import { MAX_FRAME_HEIGHT, processPartialHtml } from './openPreview.js'
import { MAX_WIDGET_SIZE, patchesSchema, widgetActionSchema } from './schema.js'

const markupTags = [
  'article',
  'section',
  'div',
  'span',
  'p',
  'h2',
  'h3',
  'h4',
  'strong',
  'em',
  'b',
  'i',
  'small',
  'br',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'code',
  'pre',
  'hr',
  'label',
  'button',
  'input',
  'select',
  'textarea',
  'option',
  'output',
  'progress',
  'table',
  'caption',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'title',
  'desc',
]

const markupAttributes = [
  'id',
  'class',
  'lang',
  'dir',
  'title',
  'for',
  'type',
  'name',
  'value',
  'min',
  'max',
  'step',
  'disabled',
  'selected',
  'checked',
  'hidden',
  'scope',
  'maxlength',
  'placeholder',
  'colspan',
  'rowspan',
  'data-action',
  'data-output',
  'data-active',
  'data-followup',
  'data-link',
  'role',
  'viewBox',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'points',
  'transform',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'opacity',
  'text-anchor',
  'dominant-baseline',
]

const controlTypes = new Set(['number', 'range', 'checkbox', 'radio', 'text', 'date'])

function sanitizeWidget(html: string) {
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: markupTags,
    ALLOWED_ATTR: markupAttributes,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ['script', 'style', 'iframe', 'link', 'base', 'form', 'foreignobject'],
  })
  // Keep widget IDs away from the frame's trusted elements without losing label associations.
  for (const node of fragment.querySelectorAll('[id], [for]')) {
    for (const attribute of ['id', 'for']) {
      const value = node.getAttribute(attribute)
      if (value !== null) {
        node.setAttribute(attribute, 'widget-' + value)
      }
    }
  }
  for (const input of fragment.querySelectorAll('input')) {
    if (!controlTypes.has(input.type)) {
      input.remove()
    }
  }
  for (const button of fragment.querySelectorAll('button')) {
    button.type = 'button'
  }
  return fragment
}

function initializeFrame(root: HTMLElement, styles: HTMLStyleElement, port: MessagePort) {
  let previousHtml: string | undefined
  let previousCss: string | undefined
  let interactive = false
  const send = (event: FrameEvent) => port.postMessage(event)
  const height = () => {
    const contentHeight = Math.max(root.getBoundingClientRect().height, root.scrollHeight)
    document.documentElement.toggleAttribute('data-scrollable', contentHeight > MAX_FRAME_HEIGHT)
    send({ type: 'height', height: contentHeight })
  }
  const observer = new ResizeObserver(height)
  observer.observe(root)
  window.addEventListener('pagehide', () => observer.disconnect(), { once: true })

  port.onmessage = (event: MessageEvent<FrameUpdate>) => {
    const message = event.data
    if (message.type === 'theme') {
      const { scheme, fontSize, ...colors } = message.theme
      document.documentElement.style.colorScheme = scheme
      document.documentElement.style.fontSize = fontSize
      for (const [key, value] of Object.entries(colors)) {
        document.documentElement.style.setProperty('--' + key, value)
      }
    } else if (message.type === 'preview') {
      interactive = message.complete && !message.waitsForScript
      root.inert = !interactive
      if (message.css !== previousCss) {
        previousCss = message.css
        // Detached widgets cannot load resources. Also omit at-rules and URL values
        // before inserting model styles so ordinary output never causes CSP noise.
        const css = message.css.replace(/\/\*[\s\S]*?\*\//g, '')
        styles.textContent = /[@\\]|url\s*\(/i.test(css) ? '' : css
      }
      const html = message.complete ? message.html : processPartialHtml(message.html)
      if (html !== previousHtml && html.length <= MAX_WIDGET_SIZE) {
        previousHtml = html
        Idiomorph.morph(root, sanitizeWidget(html), { morphStyle: 'innerHTML' })
      }
      const empty = !root.childElementCount && !root.textContent?.trim()
      send({ type: 'content', empty })
      height()
    } else {
      const result = patchesSchema.safeParse(message.patches)
      if (!result.success) {
        return
      }
      for (const { type, key, value } of result.data) {
        for (const node of root.querySelectorAll('[data-output="' + key + '"]')) {
          if (type === 'text') {
            node.textContent = value
          } else if (
            type === 'value' &&
            (node instanceof HTMLInputElement ||
              node instanceof HTMLOutputElement ||
              node instanceof HTMLSelectElement ||
              node instanceof HTMLTextAreaElement)
          ) {
            node.value = value
          } else if (type === 'markup') {
            Idiomorph.morph(node, sanitizeWidget(value), { morphStyle: 'innerHTML' })
          } else if (type === 'visible') {
            node.toggleAttribute('hidden', !value)
          } else if (type === 'active') {
            node.setAttribute('data-active', String(value))
          }
        }
      }
      interactive = true
      root.inert = false
    }
  }

  root.addEventListener('click', (event) => {
    if (!interactive || !event.isTrusted || !(event.target instanceof Element)) {
      return
    }
    const button = event.target.closest<HTMLButtonElement>('button')
    if (button?.dataset.followup) {
      send({ type: 'outbound', kind: 'sendPrompt', value: button.dataset.followup.slice(0, 1600) })
    } else if (button?.dataset.link) {
      send({ type: 'outbound', kind: 'openLink', value: button.dataset.link.slice(0, 2048) })
    } else if (button?.dataset.action) {
      dispatch(button, button.value)
    }
  })
  root.addEventListener('input', (event) => {
    const target = event.target
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLSelectElement ||
      target instanceof HTMLTextAreaElement
    ) {
      const value =
        target instanceof HTMLInputElement && target.type === 'checkbox'
          ? String(target.checked)
          : target.value
      dispatch(target, value)
    }
  })

  function dispatch(node: HTMLElement, value: string) {
    if (!interactive) {
      return
    }
    const action = widgetActionSchema.safeParse({ name: node.dataset.action, value })
    if (action.success) {
      send({ type: 'action', action: action.data })
    }
  }
}

function connect(event: MessageEvent<unknown>) {
  if (event.source !== window.parent || event.data !== FRAME_CONNECT || event.ports.length !== 1) {
    return
  }
  const root = document.getElementById('content')
  const styles = document.getElementById('widget-styles')
  if (root && styles instanceof HTMLStyleElement) {
    window.removeEventListener('message', connect)
    initializeFrame(root, styles, event.ports[0])
  }
}

if (window !== window.parent) {
  window.addEventListener('message', connect)
}
