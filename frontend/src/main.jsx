import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import LoginGate from './components/LoginGate'
import { getInitialThemeMode, resolveTheme } from './theme'

// The login screen shows before App, which keeps the theme up to date.
document.documentElement.dataset.theme = resolveTheme(getInitialThemeMode())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LoginGate />
  </StrictMode>,
)
