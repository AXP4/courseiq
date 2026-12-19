import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { User } from '../types.ts'
import { api, ApiError, getToken, LOGGED_OUT, setToken } from '../utils/api.ts'
import LoginScreen from './LoginScreen.tsx'

export type Auth = { user: User; onLogout: (everywhere: boolean) => Promise<void> }

// Shows the app only to logged-in users.
export default function AuthGate({ children }: { children: (auth: Auth) => ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [status, setStatus] = useState<'loading' | 'login' | 'offline' | 'ready'>('loading')

  const forget = useCallback(() => { setToken(null); setUser(null); setStatus('login') }, [])

  const check = useCallback(async () => {
    if (!getToken()) return setStatus('login')
    setStatus('loading')
    try {
      setUser(await api.me())
      setStatus('ready')
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'UNAUTHENTICATED' || e.code === 'ACCOUNT_DISABLED')) forget()
      else setStatus('offline')
    }
  }, [forget])

  useEffect(() => { check() }, [check])
  useEffect(() => {
    window.addEventListener(LOGGED_OUT, forget)
    return () => window.removeEventListener(LOGGED_OUT, forget)
  }, [forget])

  const logout = async (everywhere: boolean) => {
    try {
      await api.logout(everywhere)
    } catch (e) {
      // "All devices" must not look done when the server never heard about it
      if (everywhere && !(e instanceof ApiError && e.code === 'UNAUTHENTICATED')) throw e
    }
    forget()
  }

  if (status === 'ready' && user) return children({ user, onLogout: logout })
  if (status === 'login') {
    return <LoginScreen onLogin={({ token, user }) => { setToken(token); setUser(user); setStatus('ready') }} />
  }
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-4 p-4 text-center">
      {status !== 'offline' ? <p className="text-gray-500">Loading…</p> : (
        <>
          <p className="text-gray-700">The CourseIQ server is offline or waking up.</p>
          <button onClick={check} className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">Try again</button>
        </>
      )}
    </div>
  )
}
