import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { WorkoutsProvider } from './context/WorkoutsContext.jsx'
import { isNativeApp } from './native/platform'

// Comportamiento propio de la app Android (gesto atrás). La web no carga nada de esto.
if (isNativeApp()) {
  void import('./native/shell').then(({ startNativeShell }) => startNativeShell())
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <WorkoutsProvider>
      <App />
    </WorkoutsProvider>
  </StrictMode>,
)
