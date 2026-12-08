import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './styles/tokens.css'
import './styles/base.css'
import './styles/app.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'
import { UpdateBanner } from './components/UpdateBanner'
import { watchLaunches } from './lib/launch'
import { registerOffline } from './lib/offline'
import { applyTheme } from './lib/theme'
import { Toaster } from './ui/Toaster'

applyTheme()
registerOffline()
watchLaunches()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
    <UpdateBanner />
    <Toaster />
  </StrictMode>,
)
