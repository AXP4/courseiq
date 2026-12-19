import type { ErrorRequestHandler } from 'express'

/** An error the user is allowed to see. Anything else becomes a plain 500. */
export class ApiError extends Error {
  status: number
  code: string
  retryAfterSeconds?: number

  constructor(status: number, code: string, message: string, retryAfterSeconds?: number) {
    super(message)
    this.status = status
    this.code = code
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err)
  let error = err
  if (!(error instanceof ApiError)) {
    if (err?.expose && err.status < 500) error = new ApiError(err.status, 'BAD_REQUEST', 'That request could not be read.')
    else {
      console.error(err)
      error = new ApiError(500, 'INTERNAL', 'Something went wrong on our side. Please try again.')
    }
  }
  const { status, code, message, retryAfterSeconds } = error as ApiError
  if (retryAfterSeconds) res.set('Retry-After', String(retryAfterSeconds))
  res.status(status).json({ error: { code, message, retryAfterSeconds } })
}
