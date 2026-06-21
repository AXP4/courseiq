import { useState } from 'react'

export default function ApiKeySetup({ onSave }) {
  const [key, setKey] = useState('')
  const [error, setError] = useState('')

  const handleSubmit = (e) => {
    e.preventDefault()
    const trimmed = key.trim()
    if (!trimmed) {
      setError('Please enter your API key.')
      return
    }
    if (trimmed.length < 20) {
      setError('This does not look like a valid Gemini API key — please check and try again.')
      return
    }
    onSave(trimmed)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-8">
        <div className="text-center mb-8">
          <img src="/icon-192.png" alt="CourseIQ" className="w-16 h-16 rounded-2xl mx-auto mb-3" />
          <h1 className="text-3xl font-bold text-gray-900">CourseIQ</h1>
          <p className="text-gray-500 mt-2">AI-powered course outline dashboard</p>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-xl p-5 mb-6">
          <h2 className="font-semibold text-blue-900 mb-3">Get your free Gemini API key</h2>
          <ol className="space-y-2 text-sm text-blue-800">
            <li className="flex gap-2">
              <span className="font-bold">1.</span>
              <span>
                Go to{' '}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-medium hover:text-blue-600"
                >
                  aistudio.google.com/apikey
                </a>{' '}
                and sign in with your Google account
              </span>
            </li>
            <li className="flex gap-2">
              <span className="font-bold">2.</span>
              <span>Click <strong>Create API key</strong></span>
            </li>
            <li className="flex gap-2">
              <span className="font-bold">3.</span>
              <span>Copy and paste it below</span>
            </li>
          </ol>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Gemini API Key
            </label>
            <input
              type="password"
              value={key}
              onChange={e => { setKey(e.target.value); setError('') }}
              placeholder="Paste your API key here"
              className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
          </div>

          <button
            type="submit"
            className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors"
          >
            Save &amp; Continue
          </button>
        </form>

        <p className="text-xs text-gray-400 text-center mt-4">
          Your key is stored only in your browser — never sent to any server other than Google.
        </p>
      </div>
    </div>
  )
}
