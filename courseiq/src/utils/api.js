// Talks to the CourseIQ server. Locally, Vite forwards /api to it (see vite.config.js).
const BASE = import.meta.env.VITE_API_URL ?? ''
const TOKEN_KEY = 'courseiq_session'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (token) => token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY)

export class ApiError extends Error {
  constructor(code, message, retryAfterSeconds) {
    super(message)
    this.code = code
    this.retryAfterSeconds = retryAfterSeconds
  }
}

// Sent when the server no longer accepts our session; AuthGate listens for it
export const LOGGED_OUT = 'courseiq-logged-out'

/** body: an object is sent as JSON, a File as a PDF */
export async function api(path, { method = 'GET', body } = {}) {
  const token = getToken()
  const isFile = body instanceof Blob
  let res, data
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': isFile ? 'application/pdf' : 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined || isFile ? body : JSON.stringify(body),
    })
    data = await res.json()
  } catch {
    throw new ApiError('OFFLINE', "Can't reach the CourseIQ server.")
  }
  if (res.status === 401 && token) window.dispatchEvent(new Event(LOGGED_OUT))
  if (!res.ok) throw new ApiError(data.error?.code, data.error?.message ?? 'Something went wrong.', data.error?.retryAfterSeconds)
  return data
}
