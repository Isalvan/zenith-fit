import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { WorkoutsProvider } from './context/WorkoutsContext.jsx'
import { isApiMode } from './data/source'
import { startRealtime } from './data/api/realtime'

if (isApiMode()) startRealtime()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <WorkoutsProvider>
      <App />
    </WorkoutsProvider>
  </StrictMode>,
)
