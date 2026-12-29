import { authorize, beginAttempt, sessionCookie, sessionVersion } from '../server/auth.mjs'
import { readData, saveData, publicRevision, readRecovery, saveRecords } from '../server/storage.mjs'
import { vaultPage } from '../server/vault.mjs'
import { courseRequest, studentCatalogKey } from '../server/courses.mjs'
import { hasNewLessonCollision, sameRevision, validData } from '../server/validate.mjs'
import {
  findGrant,
  newGrant,
  normalizeCode,
  retainedAccess,
  studentCookie,
  studentSession,
  studentView,
} from '../server/student.mjs'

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
    if (action === 'courses' || action === 'studentCourses') {
      return await courseRequest(req, body, send)
    }
    // The portal has a separate cookie and no path to the admin snapshot or mutation handlers.
    if (action === 'studentLogout') {
      res.setHeader('Set-Cookie', studentCookie())
      return send(200, { ok: true })
    }
    if (action === 'studentLogin' || action === 'studentSession') {
      const entering = action === 'studentLogin'
      const attempt = entering ? beginAttempt(req, 'student') : null
      if (attempt?.retry) {
        res.setHeader('Retry-After', attempt.retry)
        return send(429, 'rate_limit')
      }
      const code = entering && normalizeCode(body.code)
      const id = !entering && studentSession(req)
      if (!code && !id) return send(401, 'unauthorized')
      const { data, portal } = await readData()
      const grants = portal?.grants ?? []
      const grant = entering ? findGrant(grants, code) : grants.find((g) => g.id === id)
      const view = studentView(data, grant)
      if (!view) return send(401, 'unauthorized')
      if (entering) {
        attempt.success()
        res.setHeader('Set-Cookie', studentCookie(grant))
      }
      const courseKey = studentCatalogKey(portal, grant.studentId)
      return send(200, { data: view, ...(courseKey && { courseKey }) })
    }
    const login = action === 'login'
    const version = sessionVersion(req)
    if (!login && !version) return send(401, 'unauthorized')
    const attempt =
      body && !['save', 'studentAccess', 'vault'].includes(action) ? beginAttempt(req) : null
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
    if (action === 'save' && hasNewLessonCollision(state.data.lessons, body.data.lessons))
      return send(422, 'duplicate_lesson')
    if (action === 'vault') {
      const vault = await readRecovery(state)
      return vault ? vaultPage(vault, body, send) : send(409, 'conflict')
    }
    if (action === 'studentAccess') {
      const { studentId, operation } = body
      if (!state.data.students.some((s) => s.id === studentId && !s.archived))
        return send(404, 'not_found')
      const grants = state.portal?.grants ?? []
      const current = grants.find((g) => g.studentId === studentId)
      const accessVersion = current?.id ?? 'disabled'
      if (operation === 'status') return send(200, { enabled: !!current, accessVersion })
      if (operation !== 'issue' && operation !== 'revoke') return send(400, 'invalid_data')
      if (body.accessVersion !== accessVersion) return send(409, 'conflict')
      const issued = operation === 'issue' ? newGrant(studentId) : null
      const next = grants.filter((g) => g.studentId !== studentId)
      if (issued) next.push(issued.grant)
      // Access changes don't invalidate open teacher forms. Conditional storage
      // writes still compare the latest physical revision, including access changes.
      const updated = await saveData(
        state.data,
        state.revision,
        state.auth,
        {
          ...state.portal,
          grants: next,
          revision: publicRevision(state),
        },
        state.vault,
      )
      if (!updated) return send(409, 'conflict')
      return send(200, {
        enabled: !!issued,
        accessVersion: issued?.grant.id ?? 'disabled',
        code: issued?.code,
      })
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
      const data = hasData ? body.data : state.data
      const portal = retainedAccess(state.portal, data, action === 'restore')
      state = hasData
        ? await saveRecords(state, data, auth, portal, action === 'restore')
        : await saveData(data, state.revision, auth, portal, state.vault)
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
