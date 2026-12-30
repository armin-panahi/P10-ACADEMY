import { createHmac, randomBytes } from 'node:crypto'
import { sessionVersion } from '../server/auth.mjs'
import { localFile, readData } from '../server/storage.mjs'
import { countTraffic, trafficReport, validBatch } from '../server/traffic.mjs'

// Short-lived abuse limits, independent of sign-in attempts. Rotate keys every minute.
let limits
function rateLimit(req) {
  const now = Date.now()
  if (!limits || limits.until <= now)
    limits = { secret: randomBytes(32), until: now + 60_000, hits: new Map(), total: 0 }
  const ip =
    (process.env.VERCEL && req.headers['x-vercel-forwarded-for']) || req.socket?.remoteAddress
  const key = createHmac('sha256', limits.secret)
    .update(ip || 'unknown')
    .digest('hex')
  const hits = limits.hits.get(key) || 0
  if (hits >= 45 || limits.total >= 600) return Math.ceil((limits.until - now) / 1000)
  limits.hits.set(key, hits + 1)
  limits.total++
  return 0
}

const limit = 768
const large = Symbol()
async function parse(req) {
  if (Number(req.headers['content-length']) > limit) return large
  let body = req.body
  if (body === undefined) {
    let size = 0
    const chunks = []
    for await (const chunk of req) {
      size += chunk.length
      if (size > limit) return large
      chunks.push(chunk)
    }
    body = Buffer.concat(chunks)
  }
  if (typeof body === 'string' || Buffer.isBuffer(body)) {
    if (Buffer.byteLength(body) > limit) return large
    return JSON.parse(body.toString())
  }
  return Buffer.byteLength(JSON.stringify(body)) > limit ? large : body
}

export default async function traffic(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  const send = (status, body) => {
    res.statusCode = status
    res.end(JSON.stringify(typeof body === 'string' ? { error: body } : body))
  }
  const post = req.method === 'POST'
  if (!post && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST')
    return send(405, 'method')
  }
  const { host, origin } = req.headers
  if (
    !host ||
    ((post || origin !== undefined) &&
      origin !== 'https://' + host &&
      !(localFile() && origin === 'http://' + host))
  )
    return send(403, 'origin')
  try {
    if (!post) {
      if (!(process.env.ADMIN_SECRET?.length >= 32 && process.env.ADMIN_PASSWORD?.length >= 12))
        return send(503, 'unavailable')
      const version = sessionVersion(req)
      if (!version || version !== ((await readData()).auth?.version || 'initial'))
        return send(401, 'unauthorized')
      return send(200, await trafficReport())
    }
    if (req.headers.dnt === '1' || req.headers['sec-gpc'] === '1') return send(204)
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
      return send(415, 'content_type')
    const retry = rateLimit(req)
    if (retry) {
      res.setHeader('Retry-After', retry)
      return send(429, 'limited')
    }
    const keys = await parse(req).catch(() => null)
    if (keys === large) return send(413, 'too_large')
    if (!validBatch(keys)) return send(400, 'invalid_data')
    await countTraffic(keys)
    return send(204)
  } catch {
    return send(503, 'unavailable')
  }
}
