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

export async function api(path, { method = 'GET', body } = {}) {
  const token = getToken()
  let res, data
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    data = await res.json()
  } catch {
    throw new ApiError('OFFLINE', "Can't reach the CourseIQ server.")
  }
  if (!res.ok) throw new ApiError(data.error?.code, data.error?.message ?? 'Something went wrong.', data.error?.retryAfterSeconds)
  return data
}
