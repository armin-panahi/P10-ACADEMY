import { sessionVersion } from '../server/auth.mjs'
import { readData, localFile } from '../server/storage.mjs'
import { publicSite, siteProblem } from '../server/site-model.mjs'
import { readSite, saveSite } from '../server/site-store.mjs'

// Leave headroom for response headers, JSON and the function payload budget.
const limit = 3_500_000
const tooLarge = Symbol()

async function parseBody(req) {
  if (Number(req.headers['content-length']) > limit) return tooLarge
  let input = req.body
  if (input === undefined) {
    let size = 0
    const chunks = []
    for await (const chunk of req) {
      size += chunk.length
      if (size > limit) return tooLarge
      chunks.push(chunk)
    }
    input = Buffer.concat(chunks)
  }
  if (typeof input === 'string' || Buffer.isBuffer(input)) {
    if (Buffer.byteLength(input) > limit) return tooLarge
    input = JSON.parse(input.toString())
  }
  return Buffer.byteLength(JSON.stringify(input)) > limit ? tooLarge : input
}

export default async function handleSite(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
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
    const options = new URL(req.url || '/', 'http://localhost').searchParams
    const manage = options.has('manage')
    if (!post && !manage) {
      const { site, revision } = await readSite()
      const visible = publicSite(site)
      // Search needs summaries, not the full magazine or the gallery's original images.
      if (options.has('home')) {
        visible.articles = [...visible.articles]
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((post, i) => ({ ...post, body: '', image: i < 3 ? post.image : '' }))
        visible.courses = visible.courses.map((course) => ({ ...course, syllabus: [] }))
        for (const key of ['teachers', 'projects', 'reviews']) visible[key] = visible[key].slice(0, 3)
      }
      return send(200, { site: visible, revision })
    }
    if (!(process.env.ADMIN_SECRET?.length >= 32 && process.env.ADMIN_PASSWORD?.length >= 12))
      return send(503, 'unavailable')
    const version = sessionVersion(req)
    if (!version || version !== ((await readData()).auth?.version || 'initial'))
      return send(401, 'unauthorized')
    if (!post) return send(200, await readSite())
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
      return send(415, 'content_type')
    const payload = await parseBody(req).catch(() => null)
    if (payload === tooLarge) return send(413, 'too_large')
    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      Object.keys(payload).length !== 2 ||
      typeof payload.revision !== 'string' ||
      !payload.revision ||
      payload.revision.length > 40
    )
      return send(400, 'invalid_data')
    const reason = siteProblem(payload.site)
    if (reason) return send(400, { error: 'invalid_data', reason })
    const result = await saveSite(payload.site, payload.revision)
    return result ? send(200, result) : send(409, 'conflict')
  } catch {
    return send(503, 'unavailable')
  }
}
