import { define } from '@shayxo.dev/liquidglass/element'
import clsx from 'clsx'
import { createElement, type ReactNode } from 'react'
import { usesMyChuLayout } from '../mychu/host.js'
import { useTheme } from './theme.js'
import './liquidGlass.css'

const tint = 'var(--mychu-glass-tint)'
const openUiGlassControl = '.openui-carousel-button .openui-icon-button'
let glassEnabled = false

export function GlassLens({ children, className }: { children: ReactNode; className?: string }) {
  const scheme = useTheme()
  if (!glassEnabled) {
    return <div className={className}>{children}</div>
  }
  return createElement(
    'liquid-glass',
    {
      class: clsx('mychu-glass-lens', className),
      interactive: '',
      scheme,
      tint,
    },
    children
  )
}

export function GlassBackdrop({ radius, compact = false }: { radius?: number; compact?: boolean }) {
  const scheme = useTheme()
  if (!glassEnabled) {
    return null
  }
  return createElement('liquid-glass', {
    class: clsx('mychu-glass-backdrop', compact && 'mychu-glass-compact'),
    shape: radius === undefined ? 'capsule' : 'rect',
    radius,
    lensing: 'off',
    scheme,
    tint,
    'aria-hidden': true,
  })
}

const currentScheme = () => (document.body.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light')

// The carousel controls keep their own inert glass layer. Popups use CSS on their surface.
function decorateOpenUi(target: Element) {
  if (!(target instanceof HTMLElement) || target.querySelector(':scope > .mychu-glass-backdrop')) {
    return
  }
  const layer = document.createElement('liquid-glass')
  layer.className = 'mychu-glass-backdrop mychu-glass-compact'
  layer.shape = 'capsule'
  layer.scheme = currentScheme()
  layer.tint = tint
  layer.setAttribute('aria-hidden', 'true')
  layer.setAttribute('data-openui-glass', '')
  target.prepend(layer)
}

export function setupLiquidGlass() {
  if (!usesMyChuLayout() || !window.customElements || !window.ResizeObserver) {
    return
  }
  define()
  glassEnabled = true

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') {
        document.querySelectorAll('liquid-glass[data-openui-glass]').forEach((layer) => {
          layer.setAttribute('scheme', currentScheme())
        })
        continue
      }
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement) || !node.isConnected) {
          continue
        }
        if (node.matches(openUiGlassControl)) {
          decorateOpenUi(node)
        }
        node.querySelectorAll(openUiGlassControl).forEach(decorateOpenUi)
      }
    }
  })
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-ds-dark-theme'],
  })
}
