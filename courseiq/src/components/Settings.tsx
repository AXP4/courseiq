import { useState } from 'react'
import { messageOf } from '../utils/api.ts'
import { isDevMode, setDevMode } from '../utils/devMode.ts'
import type { Auth } from './AuthGate.tsx'

type Props = Auth & { onDeleteAll: () => Promise<void>; onOpenSemesters: () => void; onBack: () => void }

export default function Settings({ user, onLogout, onDeleteAll, onOpenSemesters, onBack }: Props) {
  const [confirmClear, setConfirmClear] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [deleteMessage, setDeleteMessage] = useState('')
  const [devMode, setDevModeState] = useState(isDevMode)

  const toggleDevMode = () => {
    const next = !devMode
    setDevMode(next)
    setDevModeState(next)
  }

  const logout = (everywhere: boolean) => onLogout(everywhere).catch(e => setLogoutError(messageOf(e)))

  const deleteAll = async () => {
    setConfirmClear(false)
    try {
      await onDeleteAll()
      setDeleteMessage('All your courses are deleted.')
    } catch (e) { setDeleteMessage(`Nothing was deleted. ${messageOf(e)}`) }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-4">
        <button
          onClick={onBack}
          className="text-gray-500 hover:text-gray-700 p-1 rounded"
          aria-label="Back"
        >
          ← Back
        </button>
        <h1 className="text-xl font-bold text-gray-900">Settings</h1>
      </header>

      <main className="max-w-xl mx-auto px-6 py-8 space-y-6">
        {/* Account */}
        <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
          <h2 className="font-semibold text-gray-900 mb-1">Account</h2>
          <p className="text-sm text-gray-500 mb-4">Logged in as {user.email}</p>
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => logout(false)}
              className="bg-gray-100 text-gray-800 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-200"
            >
              Log out
            </button>
            <button
              onClick={() => logout(true)}
              className="text-red-600 px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-50"
            >
              Log out of all devices
            </button>
          </div>
          {logoutError && <p role="alert" className="text-red-600 text-sm mt-3">{logoutError}</p>}
        </div>

        {user.role === 'admin' && (
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm flex items-center justify-between gap-4">
            <div>
              <h2 className="font-semibold text-gray-900">Semester dates</h2>
              <p className="text-sm text-gray-500 mt-0.5">Set once by you, used in every student's calendar.</p>
            </div>
            <button onClick={onOpenSemesters} className="bg-gray-100 text-gray-800 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-200">Edit</button>
          </div>
        )}

        {/* Dev mode */}
        <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-gray-900">Developer Mode</h2>
              <p className="text-sm text-gray-500 mt-0.5">
                Uploads return a sample course instead of using the AI. Useful for trying out the app.
              </p>
            </div>
            <button
              onClick={toggleDevMode}
              role="switch"
              aria-checked={devMode}
              aria-label="Developer Mode"
              className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                devMode ? 'bg-orange-500' : 'bg-gray-200'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
                  devMode ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
          {devMode && (
            <p className="text-xs text-orange-600 mt-3 bg-orange-50 rounded-lg px-3 py-2">
              Dev mode is ON — every upload returns the sample course.
            </p>
          )}
        </div>

        {/* Danger zone */}
        <div className="bg-white rounded-2xl border border-red-200 p-6 shadow-sm">
          <h2 className="font-semibold text-red-700 mb-1">Danger Zone</h2>
          <p className="text-sm text-gray-500 mb-4">
            This deletes your courses and grades in every semester, on every device.
          </p>

          {confirmClear ? (
            <div className="space-y-2">
              <p className="text-sm font-medium text-red-600">
                Are you sure? This cannot be undone.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={deleteAll}
                  className="bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-700"
                >
                  Yes, delete everything
                </button>
                <button
                  onClick={() => setConfirmClear(false)}
                  className="text-gray-600 px-4 py-2 rounded-lg text-sm hover:bg-gray-100"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setConfirmClear(true)}
              className="text-red-600 border border-red-300 px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-50"
            >
              Delete all my courses
            </button>
          )}
          {deleteMessage && <p role="status" className="text-sm text-gray-600 mt-3">{deleteMessage}</p>}
        </div>

        <p className="text-xs text-gray-400 text-center">
          Your courses and grades are saved to your account. Uploaded PDFs are read once and not kept.
        </p>
      </main>
    </div>
  )
}
