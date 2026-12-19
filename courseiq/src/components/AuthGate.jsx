import { useCallback, useEffect, useState } from 'react'
import { api, getToken, LOGGED_OUT, setToken } from '../utils/api'
import LoginScreen from './LoginScreen'

// Shows the app only to logged-in users.
export default function AuthGate({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading') // loading | login | offline | ready

  const check = useCallback(async () => {
    if (!getToken()) return setStatus('login')
    setStatus('loading')
    try {
      setUser((await api('/me')).user)
      setStatus('ready')
    } catch (e) {
      if (e.code === 'UNAUTHENTICATED' || e.code === 'ACCOUNT_DISABLED') {
        setToken(null)
        setStatus('login')
      } else setStatus('offline')
    }
  }, [])

  useEffect(() => { check() }, [check])

  useEffect(() => {
    const onLoggedOut = () => { setToken(null); setUser(null); setStatus('login') }
    window.addEventListener(LOGGED_OUT, onLoggedOut)
    return () => window.removeEventListener(LOGGED_OUT, onLoggedOut)
  }, [])

  const logout = async (everywhere) => {
    try {
      await api(everywhere ? '/auth/logout-all' : '/auth/logout', { method: 'POST' })
    } catch (e) {
      // "All devices" must not look done when the server never heard about it
      if (everywhere && e.code !== 'UNAUTHENTICATED') throw e
    }
    setToken(null)
    setUser(null)
    setStatus('login')
  }

  if (status === 'ready') return children({ user, onLogout: logout })
  if (status === 'login') {
    return <LoginScreen onLogin={({ token, user }) => { setToken(token); setUser(user); setStatus('ready') }} />
  }
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-4 p-4 text-center">
      {status === 'loading' ? <p className="text-gray-500">Loading…</p> : (
        <>
          <p className="text-gray-700">The CourseIQ server is offline or waking up.</p>
          <button onClick={check} className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">Try again</button>
        </>
      )}
    </div>
  )
}
