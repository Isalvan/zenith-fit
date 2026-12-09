import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { WorkoutsProvider } from './context/WorkoutsContext.jsx'
import { RewardsProvider } from './context/RewardsContext.jsx'
import { applyStoredTheme } from './utils/achievements/themeDom'
import { isApiMode } from './data/source'
import { startRealtime } from './data/api/realtime'
import { isNativeApp } from './native/platform'

if (isApiMode()) startRealtime()
applyStoredTheme()

// Comportamiento propio de la app Android (gesto atrás). La web no carga nada de esto.
if (isNativeApp()) {
  void import('./native/shell').then(({ startNativeShell }) => startNativeShell())
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <WorkoutsProvider>
      <RewardsProvider>
        <App />
      </RewardsProvider>
    </WorkoutsProvider>
  </StrictMode>,
)
