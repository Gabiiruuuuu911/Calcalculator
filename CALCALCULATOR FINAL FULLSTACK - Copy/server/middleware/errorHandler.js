export function notFoundApi(_req, res) {
  res.status(404).json({ error: 'Not found.' })
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' })
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large.' })
  const status = err.status || 500
  if (status >= 500) console.error(err)
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : err.message })
}

/** Wraps async route handlers so rejections reach errorHandler (Express 5 does this too, kept explicit). */
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
