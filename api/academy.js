import { authenticated, login, sessionCookie } from '../server/auth.mjs'
import { readData, saveData } from '../server/storage.mjs'
import { validData } from '../server/validate.mjs'

const limit = 4_000_000
const tooLarge = Symbol('tooLarge')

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

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return send(405, 'method')
  }
  if (!(process.env.ADMIN_SECRET?.length >= 32 && process.env.ADMIN_PASSWORD?.length >= 12)) {
    return send(503, 'unavailable')
  }

  try {
    if (req.method === 'GET') {
      if (!authenticated(req)) return send(401, 'unauthorized')
      return send(200, await readData())
    }
    if (!sameOrigin(req)) return send(403, 'origin')
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return send(415, 'content_type')
    }
    if (Number(req.headers['content-length']) > limit) return send(413, 'too_large')
    const body = await parseBody(req).catch(() => undefined)
    if (body === tooLarge) return send(413, 'too_large')
    if (!body || typeof body !== 'object') return send(400, 'invalid_data')
    if (body.action === 'logout') {
      res.setHeader('Set-Cookie', sessionCookie(true))
      return send(200, { ok: true })
    }
    if (body.action === 'login') {
      const attempt = login(req, body.password)
      if (attempt.retry) {
        res.setHeader('Retry-After', attempt.retry)
        return send(429, 'rate_limit')
      }
      if (!attempt.ok) return send(401, 'unauthorized')
      const state = await readData()
      res.setHeader('Set-Cookie', sessionCookie())
      return send(200, state)
    }
    if (!authenticated(req)) return send(401, 'unauthorized')
    const { data, revision } = body
    if (
      body.action !== 'save' ||
      !validData(data) ||
      typeof revision !== 'string' ||
      !/^[\w".:/+=-]{1,256}$/.test(revision)
    )
      return send(400, 'invalid_data')
    const state = await saveData(data, revision)
    return state ? send(200, state) : send(409, 'conflict')
  } catch (error) {
    // Keep details, request data, customer names and service credentials out of logs.
    console.error('Academy storage failed', error?.name)
    return send(503, 'unavailable')
  }
}
