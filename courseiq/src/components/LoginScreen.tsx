import { useEffect, useState, type FormEvent } from 'react'
import type { User } from '../types.ts'
import { api, ApiError, messageOf } from '../utils/api.ts'

const input = 'w-full border border-gray-300 rounded-lg px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent'

export default function LoginScreen({ onLogin }: { onLogin: (login: { token: string; user: User }) => void }) {
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(0) // seconds until another code can be requested

  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(messageOf(e))
      return e
    } finally {
      setBusy(false)
    }
  }

  const sendCode = async () => {
    const failed = await run(async () => {
      await api.requestCode(email)
      setCode('')
      setStep('code')
      setWait(60)
    })
    if (failed instanceof ApiError && failed.retryAfterSeconds) setWait(failed.retryAfterSeconds)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (step === 'email') return sendCode()
    run(async () => onLogin(await api.verifyCode(email, code)))
  }

  const waitText = wait > 90 ? `${Math.ceil(wait / 60)} min` : `${wait}s`

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl p-8 w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900">CourseIQ</h1>
          <p className="text-gray-500 mt-2">
            {step === 'email' ? 'Log in with your UCalgary email' : <>We sent a 6-digit code to <strong>{email.trim()}</strong></>}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {step === 'email' ? (
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input id="email" type="email" autoComplete="email" autoFocus required value={email}
                onChange={e => { setEmail(e.target.value); setError('') }} placeholder="first.last@ucalgary.ca" className={input} />
            </div>
          ) : (
            <div>
              <label htmlFor="code" className="block text-sm font-medium text-gray-700 mb-1">Code</label>
              <input id="code" key="code" inputMode="numeric" autoComplete="one-time-code" autoFocus required value={code}
                onChange={e => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setError('') }}
                placeholder="123456" className={`${input} text-center text-2xl tracking-[0.4em] font-mono`} />
              <p className="text-xs text-gray-500 mt-2">It expires in 10 minutes. Not there? Check your junk folder.</p>
            </div>
          )}

          {error && <p role="alert" className="text-red-600 text-sm">{error}</p>}

          <button type="submit" disabled={busy || (step === 'email' ? wait > 0 : code.length !== 6)}
            className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
            {busy ? 'One moment…' : step === 'code' ? 'Log in' : wait > 0 ? `Try again in ${waitText}` : 'Email me a code'}
          </button>
        </form>

        {step === 'code' && (
          <div className="flex justify-between mt-4 text-sm">
            <button onClick={() => { setStep('email'); setError(''); setWait(0) }} className="text-gray-500 hover:text-gray-700">Change email</button>
            <button onClick={sendCode} disabled={busy || wait > 0} className="text-blue-600 hover:text-blue-800 disabled:text-gray-400">
              {wait > 0 ? `New code in ${waitText}` : 'Send a new code'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
