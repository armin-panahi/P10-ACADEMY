import { authorize, beginAttempt, sessionCookie, sessionVersion } from '../server/auth.mjs'
import { readData, saveData } from '../server/storage.mjs'
import { sameRevision, validData } from '../server/validate.mjs'

const limit = 4_000_000
const tooLarge = Symbol('tooLarge')
const publicRevision = (state) => state.auth?.viewRevision ?? state.revision

// Vercel parses JSON before invoking the function. Vite passes a raw Node stream.
async function parseBody(req) {
  let value = req.body
  if (value === undefined) {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > limit) return tooLarge
      chunks.push(chunk)
    }
    value = Buffer.concat(chunks)
  }
  if (Buffer.isBuffer(value) || typeof value === 'string') value = JSON.parse(value.toString())
  return value
}

function sameOrigin(req) {
  const { host, origin } = req.headers
  if (!host || !origin) return false
  return (
    origin === 'https://' + host ||
    (!process.env.VERCEL && process.env.NODE_ENV !== 'production' && origin === 'http://' + host)
  )
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  function send(status, value) {
    res.statusCode = status
    res.end(JSON.stringify(typeof value === 'string' ? { error: value } : value))
  }
  // Never serialize the storage record directly. Authentication metadata is server-only.
  function snapshot(state) {
    return send(200, {
      data: state.data,
      revision: publicRevision(state),
      twoFactor: Boolean(state.auth?.factor),
    })
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return send(405, 'method')
  }
  if (!(process.env.ADMIN_SECRET?.length >= 32 && process.env.ADMIN_PASSWORD?.length >= 12)) {
    return send(503, 'unavailable')
  }

  try {
    let body
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return send(403, 'origin')
      if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        return send(415, 'content_type')
      }
      if (Number(req.headers['content-length']) > limit) return send(413, 'too_large')
      body = await parseBody(req).catch(() => undefined)
      if (body === tooLarge) return send(413, 'too_large')
      if (!body || typeof body !== 'object') return send(400, 'invalid_data')
      if (body.action === 'logout') {
        res.setHeader('Set-Cookie', sessionCookie(true))
        return send(200, { ok: true })
      }
    }
    const action = body?.action
    const login = action === 'login'
    const version = sessionVersion(req)
    if (!login && !version) return send(401, 'unauthorized')
    const attempt = body && action !== 'save' ? beginAttempt(req) : null
    if (attempt?.retry) {
      res.setHeader('Retry-After', attempt.retry)
      return send(429, 'rate_limit')
    }
    let state = await readData()
    if (!login && version !== (state.auth?.version || 'initial')) return send(401, 'unauthorized')
    if (!body) return snapshot(state)
    const hasData = action === 'save' || action === 'restore'
    if (hasData && !validData(body.data)) return send(400, 'invalid_data')
    if (!login) {
      if (typeof body.revision !== 'string' || !/^[\w".:/+=-]{1,256}$/.test(body.revision))
        return send(400, 'invalid_data')
      if (!sameRevision(body.revision, publicRevision(state))) return send(409, 'conflict')
    }
    let result = {}
    if (attempt) {
      result = await authorize(state.auth, body)
      if (result.status === 428) attempt.challenge()
      if (result.error) return send(result.status, result.error)
      attempt.success()
    }
    if (hasData || result.auth) {
      // Consuming an OTP writes the replay counter, not student data. Keep open tabs'
      // revisions valid while the storage layer still checks the latest ETag on every write.
      const auth = result.auth ?? state.auth
      if (login) auth.viewRevision = publicRevision(state)
      else if (auth) delete auth.viewRevision
      state = await saveData(hasData ? body.data : state.data, state.revision, auth)
      if (!state) return send(409, 'conflict')
    }
    if (login || result.auth) res.setHeader('Set-Cookie', sessionCookie(false, state.auth))
    return snapshot(state)
  } catch (error) {
    // Keep details, request data, customer names and service credentials out of logs.
    console.error('Academy storage failed', error?.name)
    return send(503, 'unavailable')
  }
}
