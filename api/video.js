import { handleUpload } from '@vercel/blob/client'
import { sessionVersion } from '../server/auth.mjs'
import { validMedia } from '../server/course-model.mjs'
import { canWatch, reserveMedia } from '../server/courses.mjs'
import { maxVideoSize, mediaType, serveVideo, writeLocalVideo } from '../server/media.mjs'
import { localFile, readData } from '../server/storage.mjs'
import { studentSession } from '../server/student.mjs'

async function tokenBody(req) {
  let body = req.body
  if (body === undefined) {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 4096) return null
      chunks.push(chunk)
    }
    body = Buffer.concat(chunks)
  }
  if (typeof body !== 'string' && !Buffer.isBuffer(body)) return body
  return JSON.parse(body.toString())
}

export default async function video(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  function send(status, value) {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify(typeof value === 'string' ? { error: value } : value))
  }

  const upload = req.method === 'POST'
  if (!upload && req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD, POST')
    return send(405, 'method')
  }
  const { host, origin } = req.headers
  if (
    (upload || origin) &&
    (!host || (origin !== 'https://' + host && !(localFile() && origin === 'http://' + host)))
  )
    return send(403, 'origin')
  if (!(process.env.ADMIN_SECRET?.length >= 32 && process.env.ADMIN_PASSWORD?.length >= 12))
    return send(503, 'unavailable')

  try {
    const query = new URL(req.url, 'https://localhost').searchParams
    const role = upload ? 'admin' : query.get('role')
    const media = query.get('media')
    if (role !== 'admin' && role !== 'student') return send(400, 'invalid_data')
    if (!upload && !validMedia(media)) return send(400, 'invalid_data')
    const version = role === 'admin' ? sessionVersion(req) : null
    const grantId = role === 'student' ? studentSession(req) : null
    if (!version && !grantId) return send(401, 'unauthorized')
    const state = await readData()
    if (role === 'admin' && version !== (state.auth?.version || 'initial'))
      return send(401, 'unauthorized')
    if (!upload) {
      if (!canWatch(state, role, grantId, media)) return send(404, 'not_found')
      return await serveVideo(req, res, media)
    }

    const type = req.headers['content-type']?.split(';')[0].trim().toLowerCase()
    const size = Number(req.headers['content-length'])
    if (localFile()) {
      if (!validMedia(media)) return send(400, 'invalid_data')
      if (type !== mediaType(media)) return send(415, 'content_type')
      // Require a bounded raw request. Node enforces the declared length.
      if (!Number.isSafeInteger(size) || size < 1) return send(400, 'invalid_data')
      if (size > maxVideoSize) return send(413, 'too_large')
      if (!(await reserveMedia(req, media))) return send(409, 'conflict')
      await writeLocalVideo(req, media, size)
      return send(200, { ok: true })
    }

    if (type !== 'application/json') return send(415, 'content_type')
    if (size > 4096) return send(413, 'too_large')
    const body = await tokenBody(req).catch(() => null)
    const path = body?.payload?.pathname
    if (
      body?.type !== 'blob.generate-client-token' ||
      typeof path !== 'string' ||
      !path.startsWith('courses/')
    )
      return send(400, 'invalid_data')
    const target = path.slice('courses/'.length)
    if (!validMedia(target)) return send(400, 'invalid_data')
    if (!(await reserveMedia(req, target))) return send(409, 'conflict')
    const token = await handleUpload({
      request: req,
      body,
      onBeforeGenerateToken: async () => ({
        allowedContentTypes: [mediaType(target)],
        maximumSizeInBytes: maxVideoSize,
        addRandomSuffix: false,
        allowOverwrite: false,
        validUntil: Date.now() + 60 * 60 * 1000,
      }),
    })
    return send(200, token)
  } catch (error) {
    if (res.destroyed) return
    if (res.headersSent) return res.destroy()
    if (error.code === 'EEXIST') return send(409, 'conflict')
    console.error('Video storage failed', error?.name)
    return send(503, 'unavailable')
  }
}
