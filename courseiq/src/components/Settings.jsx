import { useState } from 'react'

export default function Settings({ apiKey, onUpdateKey, onDeleteKey, onClearAll, onBack }) {
  const [newKey, setNewKey] = useState('')
  const [showKeyInput, setShowKeyInput] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [saved, setSaved] = useState(false)

  const handleSaveKey = () => {
    const trimmed = newKey.trim()
    if (!trimmed) return
    onUpdateKey(trimmed)
    setNewKey('')
    setShowKeyInput(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const maskedKey = apiKey
    ? apiKey.slice(0, 6) + '••••••••••••' + apiKey.slice(-4)
    : ''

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
        {/* API Key section */}
        <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
          <h2 className="font-semibold text-gray-900 mb-1">Groq API Key</h2>
          <p className="text-sm text-gray-500 mb-4">
            Used to parse your course outline PDFs with AI.
          </p>

          <div className="bg-gray-50 rounded-lg px-4 py-2 text-sm font-mono text-gray-700 mb-4 border border-gray-200">
            {maskedKey}
          </div>

          {saved && (
            <p className="text-green-600 text-sm mb-3">API key updated.</p>
          )}

          {showKeyInput ? (
            <div className="space-y-2">
              <input
                type="password"
                value={newKey}
                onChange={e => setNewKey(e.target.value)}
                placeholder="Paste new API key..."
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                autoFocus
              />
              <div className="flex gap-2">
                <button
                  onClick={handleSaveKey}
                  className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700"
                >
                  Save Key
                </button>
                <button
                  onClick={() => { setShowKeyInput(false); setNewKey('') }}
                  className="text-gray-600 px-4 py-2 rounded-lg text-sm hover:bg-gray-100"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={() => setShowKeyInput(true)}
                className="bg-gray-100 text-gray-800 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-200"
              >
                Update Key
              </button>
              <button
                onClick={onDeleteKey}
                className="text-red-600 px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-50"
              >
                Delete Key
              </button>
            </div>
          )}
        </div>

        {/* Danger zone */}
        <div className="bg-white rounded-2xl border border-red-200 p-6 shadow-sm">
          <h2 className="font-semibold text-red-700 mb-1">Danger Zone</h2>
          <p className="text-sm text-gray-500 mb-4">
            This will delete all courses, your selected semester, and reset the app. Your API key will also be removed.
          </p>

          {confirmClear ? (
            <div className="space-y-2">
              <p className="text-sm font-medium text-red-600">
                Are you sure? This cannot be undone.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={onClearAll}
                  className="bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-700"
                >
                  Yes, clear everything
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
              Clear All Data
            </button>
          )}
        </div>

        <p className="text-xs text-gray-400 text-center">
          CourseIQ stores all data locally in your browser only.
        </p>
      </main>
    </div>
  )
}
