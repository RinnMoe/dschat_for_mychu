import { createRoot } from 'react-dom/client'
import { useSettings } from './services/settings.js'
import { App } from './app/App.js'
import { setupTheme } from './app/theme.js'
import { setupLiquidGlass } from './app/liquidGlass.js'
import { ensureKatex } from './services/markdown/katex.js'
import { setupHostSettings } from './mychu/settings.js'
import './app/theme.css'
import './app/global.css'

setupTheme()
const root = createRoot(document.getElementById('root') as HTMLElement)
if (new URLSearchParams(location.search).get('view') === 'onboarding') {
  useSettings.setState({ locale: 'zh-CN' })
  const finish = () => location.replace('?view=onboarding-complete')
  void import('./components/onboarding/Onboarding.js').then(
    ({ Onboarding }) => root.render(<Onboarding onFinish={finish} />),
    () =>
      root.render(
        <main>
          <p>功能介绍加载失败</p>
          <button type="button" onClick={() => location.reload()}>
            重试
          </button>
          <button type="button" onClick={finish}>
            跳过
          </button>
        </main>
      )
  )
} else {
  ensureKatex()
  setupLiquidGlass()
  setupHostSettings()
  root.render(<App />)
}
