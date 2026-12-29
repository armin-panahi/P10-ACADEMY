import { beginAttempt, sessionVersion } from '../server/auth.mjs'
import { localFile, readData } from '../server/storage.mjs'
import { inbox, normalizeRequest, validRequestId } from '../server/requests.mjs'

const limit = 4096
const tooLarge = Symbol('tooLarge')

// Vercel may have decoded JSON already. Local development supplies the raw stream.
async function parseBody(req) {
  if (Number(req.headers['content-length']) > limit) return tooLarge
  let value = req.body
  if (value === undefined) {
    let bytes = 0
    const chunks = []
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > limit) return tooLarge
      chunks.push(chunk)
    }
    value = Buffer.concat(chunks)
  }
  if (typeof value === 'string' || Buffer.isBuffer(value))
    return Buffer.byteLength(value) > limit ? tooLarge : JSON.parse(value.toString())
  return Buffer.byteLength(JSON.stringify(value)) > limit ? tooLarge : value
}

export default async function requests(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  const send = (status, data) => {
    res.statusCode = status
    res.end(JSON.stringify(typeof data === 'string' ? { error: data } : data))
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
  if (!(process.env.ADMIN_SECRET?.length >= 32 && process.env.ADMIN_PASSWORD?.length >= 12))
    return send(503, 'unavailable')

  try {
    let body
    if (post) {
      if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
        return send(415, 'content_type')
      body = await parseBody(req).catch(() => null)
      if (body === tooLarge) return send(413, 'too_large')
      if (!body || typeof body !== 'object' || Array.isArray(body)) return send(400, 'invalid_data')
      if (!Object.hasOwn(body, 'action')) {
        // Count successes as well. This scope never affects teacher or student sign-in.
        const { retry } = beginAttempt(req, 'membership')
        if (retry) {
          res.setHeader('Retry-After', retry)
          return send(429, 'rate_limit')
        }
        if (typeof body.website === 'string' && body.website) return send(200, { ok: true })
        const submission = normalizeRequest(body)
        if (!submission) return send(400, 'invalid_data')
        await inbox({ submission })
        return send(200, { ok: true })
      }
      if (body.action !== 'remove' || Object.keys(body).length !== 2 || !validRequestId(body.id))
        return send(400, 'invalid_data')
    }

    // Both the signature and the current revocation version are required.
    const version = sessionVersion(req)
    if (!version || version !== ((await readData()).auth?.version || 'initial'))
      return send(401, 'unauthorized')
    if (!post) return send(200, { requests: await inbox() })
    await inbox({ remove: body.id })
    return send(200, { ok: true })
  } catch {
    return send(503, 'unavailable')
  }
}
