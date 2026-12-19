import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import AuthGate from './components/AuthGate.tsx'
import './index.css'

localStorage.removeItem('courseiq_api_key') // v3 kept the student's Gemini key here; no longer needed

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate>{auth => <App {...auth} />}</AuthGate>
  </StrictMode>,
)
