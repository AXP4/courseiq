import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import AuthGate from './components/AuthGate.jsx'
import './index.css'

localStorage.removeItem('courseiq_api_key') // v3 kept the student's Gemini key here; no longer needed

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthGate>{auth => <App {...auth} />}</AuthGate>
  </React.StrictMode>,
)
