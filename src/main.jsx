import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { WorkoutsProvider } from './context/WorkoutsContext.jsx'
import { RewardsProvider } from './context/RewardsContext.jsx'
import { applyStoredTheme } from './utils/achievements/themeDom'
import { isApiMode } from './data/source'
import { startRealtime } from './data/api/realtime'

if (isApiMode()) startRealtime()
applyStoredTheme()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <WorkoutsProvider>
      <RewardsProvider>
        <App />
      </RewardsProvider>
    </WorkoutsProvider>
  </StrictMode>,
)
