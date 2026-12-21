/**
 * Small fetch wrapper for the CalCalculator REST API.
 * JSON in/out, cookie session, throws Error(message) using the server's `error` field.
 */

let unauthorizedHandler = null

export function onUnauthorized(handler) {
  unauthorizedHandler = handler
}

async function request(method, path, body) {
  let res
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.')
  }

  let data = null
  try {
    data = await res.json()
  } catch {
    // empty or non-JSON body
  }

  if (!res.ok) {
    // Sign-in screens handle their own 401s ("incorrect password"); everything else means the session ended.
    if (res.status === 401 && !path.startsWith('/api/auth/') && unauthorizedHandler) unauthorizedHandler()
    const err = new Error(data?.error || `Request failed (${res.status}).`)
    err.status = res.status
    throw err
  }
  return data
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body = {}) => request('POST', path, body),
  put: (path, body = {}) => request('PUT', path, body),
  patch: (path, body = {}) => request('PATCH', path, body),
  delete: (path) => request('DELETE', path),
}
