// Talks to the CourseIQ server. Locally, Vite forwards /api to it (see vite.config.js).
import type { CourseChanges, Draft, SavedCourse, Semester, User, SemesterDates } from '../types.ts'

const BASE: string = import.meta.env.VITE_API_URL ?? ''
const TOKEN_KEY = 'courseiq_session'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (token: string | null) => token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY)

export class ApiError extends Error {
  code: string
  retryAfterSeconds?: number
  constructor(code: string, message: string, retryAfterSeconds?: number) {
    super(message)
    this.code = code
    this.retryAfterSeconds = retryAfterSeconds
  }
}
export const messageOf = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.'

// Sent when the server no longer accepts our session; AuthGate listens for it
export const LOGGED_OUT = 'courseiq-logged-out'

type Options = { method?: string; body?: unknown; keepalive?: boolean }

/** body: an object is sent as JSON, a File as a PDF */
async function call<T>(path: string, { method = 'GET', body, keepalive }: Options = {}): Promise<T> {
  const token = getToken()
  const file = body instanceof Blob ? body : undefined
  let res, data
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method, keepalive,
      headers: {
        ...(body !== undefined && { 'Content-Type': file ? 'application/pdf' : 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: file ?? (body === undefined ? undefined : JSON.stringify(body)),
    })
    data = await res.json()
  } catch {
    throw new ApiError('OFFLINE', "Can't reach the CourseIQ server.")
  }
  if (res.status === 401 && token) window.dispatchEvent(new Event(LOGGED_OUT))
  if (!res.ok) throw new ApiError(data.error?.code, data.error?.message ?? 'Something went wrong.', data.error?.retryAfterSeconds)
  return data
}

type Login = { token: string; user: User }
const ok = { method: 'POST' }

export const api = {
  requestCode: (email: string) => call('/auth/request-code', { ...ok, body: { email } }),
  verifyCode: (email: string, code: string) => call<Login>('/auth/verify-code', { ...ok, body: { email, code } }),
  logout: (everywhere: boolean) => call(everywhere ? '/auth/logout-all' : '/auth/logout', ok),
  me: async () => (await call<{ user: User }>('/me')).user,

  semesters: async () => (await call<{ semesters: Semester[] }>('/semesters')).semesters,
  saveSemester: async (season: string, year: number, dates: SemesterDates) =>
    (await call<{ semester: Semester }>(`/semesters/${season}/${year}`, { method: 'PUT', body: dates })).semester,
  deleteSemester: (id: string) => call(`/semesters/${id}`, { method: 'DELETE' }),

  parse: async (file: File): Promise<Draft> => {
    const { parseId, course } = await call<{ parseId: string; course: Draft['data'] }>('/parse', { ...ok, body: file })
    return { parseId, data: course, selectedSections: {} }
  },

  courses: async (semesterId: string) => (await call<{ courses: SavedCourse[] }>(`/courses?semesterId=${semesterId}`)).courses,
  addCourse: async (course: Draft & Pick<SavedCourse, 'semesterId' | 'color'>) => (await call<{ course: SavedCourse }>('/courses', { ...ok, body: course })).course,
  // keepalive: the last mark typed is still sent when the tab closes. Browsers allow that only for small requests.
  changeCourse: (id: string, changes: CourseChanges) => call(`/courses/${id}`, { method: 'PATCH', body: changes, keepalive: !changes.data }),
  deleteCourse: (id: string) => call(`/courses/${id}`, { method: 'DELETE' }),
  deleteAllCourses: () => call('/courses', { method: 'DELETE' }),
}
