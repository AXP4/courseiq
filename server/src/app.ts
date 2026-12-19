import express from 'express'
import { authRoutes, requireUser } from './auth.ts'
import type { Pool } from './db.ts'
import type { SendLoginCode } from './email.ts'
import { ApiError, errorHandler } from './errors.ts'

export type AppOptions = {
  pool: Pool
  sendLoginCode: SendLoginCode
  codePepper: string
  adminEmails: string[]
  allowedOrigins: string[]
  trustProxy: boolean
}

export function createApp(options: AppOptions) {
  const app = express()
  app.disable('x-powered-by')
  if (options.trustProxy) app.set('trust proxy', 1)

  // Only our own website may call the API from a browser
  app.use((req, res, next) => {
    const origin = req.get('origin')
    res.vary('Origin')
    if (origin && options.allowedOrigins.includes(origin)) {
      res.set({
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE',
        'Access-Control-Expose-Headers': 'Retry-After',
        'Access-Control-Max-Age': '86400',
      })
    }
    if (req.method === 'OPTIONS') return void res.sendStatus(204)
    next()
  })
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  app.use(express.json({ limit: '10kb' }))

  app.get('/api/health', (_req, res) => { res.json({ ok: true }) })
  app.use('/api/auth', authRoutes(options))
  app.get('/api/me', requireUser(options.pool), (_req, res) => { res.json({ user: res.locals.session.user }) })

  app.use(() => { throw new ApiError(404, 'NOT_FOUND', 'Not found.') })
  app.use(errorHandler)
  return app
}
