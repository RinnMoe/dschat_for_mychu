import { createRoot } from 'react-dom/client'
import { App } from './app/App.js'
import { setupTheme } from './app/theme.js'
import { LiquidGlassFilters, setupLiquidGlass } from './app/liquidGlass.js'
import { ensureKatex } from './services/markdown/katex.js'
import { setupHostSettings } from './mychu/settings.js'
import './app/theme.css'
import './app/global.css'

ensureKatex()
setupTheme()
setupLiquidGlass()
setupHostSettings()

createRoot(document.getElementById('root') as HTMLElement).render(
  <>
    <LiquidGlassFilters />
    <App />
  </>
)
