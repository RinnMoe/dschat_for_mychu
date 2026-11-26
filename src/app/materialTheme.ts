import {
  Hct,
  MaterialDynamicColors,
  SchemeTonalSpot,
  argbFromHex,
  hexFromArgb,
} from '@material/material-color-utilities'
import type { Theme } from './theme.js'

const roles = {
  primary: MaterialDynamicColors.primary,
  'on-primary': MaterialDynamicColors.onPrimary,
  'primary-container': MaterialDynamicColors.primaryContainer,
  'on-primary-container': MaterialDynamicColors.onPrimaryContainer,
  secondary: MaterialDynamicColors.secondary,
  'secondary-container': MaterialDynamicColors.secondaryContainer,
  'on-secondary-container': MaterialDynamicColors.onSecondaryContainer,
  tertiary: MaterialDynamicColors.tertiary,
  'tertiary-container': MaterialDynamicColors.tertiaryContainer,
  'on-tertiary-container': MaterialDynamicColors.onTertiaryContainer,
  surface: MaterialDynamicColors.surface,
  'surface-container-low': MaterialDynamicColors.surfaceContainerLow,
  'surface-container': MaterialDynamicColors.surfaceContainer,
  'surface-container-high': MaterialDynamicColors.surfaceContainerHigh,
  'surface-container-highest': MaterialDynamicColors.surfaceContainerHighest,
  'on-surface': MaterialDynamicColors.onSurface,
  'on-surface-variant': MaterialDynamicColors.onSurfaceVariant,
  outline: MaterialDynamicColors.outline,
  'outline-variant': MaterialDynamicColors.outlineVariant,
  'inverse-surface': MaterialDynamicColors.inverseSurface,
  'inverse-on-surface': MaterialDynamicColors.inverseOnSurface,
  'inverse-primary': MaterialDynamicColors.inversePrimary,
  error: MaterialDynamicColors.error,
  'on-error': MaterialDynamicColors.onError,
  'error-container': MaterialDynamicColors.errorContainer,
  'on-error-container': MaterialDynamicColors.onErrorContainer,
} as const

type ColorRole = keyof typeof roles

// The first alias is the role exported by MyCHU. The remaining aliases consume the same role
// when the host supplies a partial palette, or when reopening a portable export.
const roleAliases: Partial<Record<ColorRole, readonly string[]>> = {
  primary: [
    '--dsw-alias-brand-primary',
    '--dsw-alias-brand-text',
    '--dsw-alias-button-primary-fill',
    '--dsw-alias-button-primary-hover',
    '--dsw-alias-button-contrast-fill',
    '--dsw-alias-button-ghost-active-border',
  ],
  'on-primary': [
    '--dsw-alias-label-primary-foreground',
    '--dsw-alias-label-primary-inverted',
    '--dsw-alias-brand-primary-invert',
  ],
  'primary-container': [
    '--dsw-alias-button-ghost-active-fill',
    '--dsw-alias-button-info-hover',
    '--dsw-specific-bubble',
  ],
  'on-primary-container': ['--dsw-specific-bubble-foreground'],
  'secondary-container': ['--dsw-specific-sidebar-nav-item-active-accent'],
  'on-secondary-container': ['--dsw-specific-sidebar-nav-item-active-foreground'],
  surface: ['--dsw-alias-bg-base'],
  'surface-container-low': ['--dsw-alias-bg-layer-2', '--dsw-specific-sidebar-fill'],
  'surface-container': ['--dsw-alias-bg-layer-3'],
  'surface-container-high': [
    '--dsw-alias-button-elevated-fill',
    '--dsw-alias-markdown-citation',
    '--dsw-alias-markdown-code-block',
    '--dsw-alias-markdown-code-block-banner',
    '--dsw-specific-login-input',
    '--dsw-specific-menu',
    '--dsw-specific-selector',
    '--dsw-specific-sidebar-nav-item-hover',
  ],
  'surface-container-highest': [
    '--dsw-alias-markdown-inline-code',
    '--dsw-alias-markdown-placeholder',
    '--dsw-alias-markdown-tag',
  ],
  'on-surface': ['--dsw-alias-label-primary'],
  'on-surface-variant': [
    '--dsw-alias-label-secondary',
    '--dsw-alias-label-caption',
    '--dsw-alias-label-tertiary',
  ],
  outline: ['--dsw-alias-label-dimmed'],
  'outline-variant': ['--dsw-alias-border-l3'],
  'inverse-surface': ['--dsw-alias-tooltip-bg', '--dsw-alias-toast-bg'],
  'inverse-on-surface': ['--dsw-alias-tooltip-foreground', '--dsw-alias-toast-foreground'],
  'inverse-primary': ['--dsw-alias-toast-link'],
  error: ['--dsw-alias-state-error-primary', '--dsw-alias-state-error-secondary'],
  'on-error': ['--dsw-alias-label-on-error'],
}

const roleName = (role: ColorRole) => '--md-sys-color-' + role
const colorRoles = Object.keys(roles) as ColorRole[]

export function snapshotMaterialTheme() {
  const computed = getComputedStyle(document.body)
  return Object.fromEntries(
    colorRoles.map((role) => [role, computed.getPropertyValue(roleName(role)).trim()])
  )
}

function isCssColor(value: string | undefined): value is string {
  return !!value && !/[;{}]/.test(value) && CSS.supports('color', value)
}

function readHostColors(body: HTMLElement, sheet: CSSStyleSheet | null | undefined) {
  const computed = getComputedStyle(body)
  const colors = new Map<string, string>()
  for (const rule of Array.from(sheet?.cssRules ?? [])) {
    if (!(rule instanceof CSSStyleRule) || !body.matches(rule.selectorText)) {
      continue
    }
    for (const name of Array.from(rule.style)) {
      if (name.startsWith('--dsw-alias-') || name.startsWith('--dsw-specific-')) {
        const value = computed.getPropertyValue(name).trim()
        if (isCssColor(value)) {
          colors.set(name, value)
        }
      }
    }
  }
  return colors
}

const projectedAliases = new Set<string>()

export function applyMaterialTheme(
  theme: Theme,
  hostSheet: CSSStyleSheet | null | undefined,
  seed?: string,
  snapshot?: Record<string, string>
) {
  const body = document.body
  const style = body.style
  for (const alias of projectedAliases) {
    style.removeProperty(alias)
  }
  projectedAliases.clear()
  const hostColors = readHostColors(body, hostSheet)
  const hostPrimary = hostColors.get('--dsw-alias-brand-primary')
  const source = [seed, hostPrimary, snapshot?.primary].find(
    (value) => value && /^#[0-9a-f]{6}$/i.test(value)
  )
  const scheme = new SchemeTonalSpot(
    Hct.fromInt(argbFromHex(source ?? '#3964fe')),
    theme === 'dark',
    0
  )
  const hasMaterialPalette = hostColors.size > 0 || source !== undefined || snapshot !== undefined

  function fillAlias(alias: string, colorRole: ColorRole) {
    if (hasMaterialPalette && !hostColors.has(alias)) {
      style.setProperty(alias, 'var(' + roleName(colorRole) + ')')
      projectedAliases.add(alias)
    }
  }

  for (const role of colorRoles) {
    const aliases = roleAliases[role] ?? []
    const supplied = snapshot?.[role] ?? hostColors.get(aliases[0])
    style.setProperty(
      roleName(role),
      isCssColor(supplied) ? supplied : hexFromArgb(roles[role].getArgb(scheme))
    )
    for (const alias of aliases) {
      fillAlias(alias, role)
    }
  }
  fillAlias(
    '--dsw-specific-input-major',
    theme === 'dark' ? 'surface-container-high' : 'surface-container'
  )
}

export const materialColor = (role: ColorRole) =>
  getComputedStyle(document.body).getPropertyValue(roleName(role)).trim()
