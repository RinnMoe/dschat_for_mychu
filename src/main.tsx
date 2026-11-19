import { createRoot } from 'react-dom/client'
import { App } from './app/App.js'
import { setupTheme } from './app/theme.js'
import { LiquidGlassFilters, setupLiquidGlass } from './app/liquidGlass.js'
import { ensureKatex } from './services/markdown/katex.js'
import './app/theme.css'
import './app/global.css'
import './mychu/backup.js'

ensureKatex()
setupTheme()
setupLiquidGlass()

createRoot(document.getElementById('root') as HTMLElement).render(
  <>
    <LiquidGlassFilters />
    <App />
  </>
)
