import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { validLibrary, retainedLibrary } from './course-model.mjs'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const lifetime = 12 * 60 * 60
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran' })
const nonce = () => randomBytes(18).toString('base64url')

function cookieName() {
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') return '__Host-p10-student'
  return process.env.P10_LOCAL_PREVIEW === '1' ? 'p10-student-preview' : 'p10-student'
}

function sign(scope, value) {
  return createHmac('sha256', process.env.ADMIN_SECRET)
    .update(cookieName() + ':' + scope + ':' + value)
    .digest('base64url')
}

function equal(a, b) {
  return timingSafeEqual(Buffer.from(a), Buffer.from(b))
}

export function newGrant(studentId) {
  const raw = Array.from(randomBytes(20), (v) => alphabet[v % 32]).join('')
  return {
    code: raw.match(/.{4}/g).join('-'),
    grant: { studentId, id: nonce(), digest: sign('code', raw) },
  }
}

export function normalizeCode(code) {
  if (typeof code !== 'string' || code.length > 80) return null
  const raw = code
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/[\s-]/g, '')
    .toUpperCase()
  return /^[A-HJ-NP-Z2-9]{20}$/.test(raw) ? raw : null
}

export function findGrant(grants, code) {
  const digest = sign('code', code)
  return grants.find((g) => equal(g.digest, digest))
}

export function studentCookie(grant) {
  const name = cookieName()
  const payload = [Date.now() + lifetime * 1000, nonce(), grant?.id].join('.')
  const value = grant ? payload + '.' + sign('session', payload) : ''
  return (
    name +
    '=' +
    value +
    '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
    (grant ? lifetime : 0) +
    (name.startsWith('__Host-') ? '; Secure' : '')
  )
}

export function studentSession(req) {
  const prefix = cookieName() + '='
  const token = req.headers.cookie
    ?.split(/;\s*/)
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length)
  if (!token || !/^\d{13}\.[\w-]{24}\.[\w-]{24}\.[\w-]{43}$/.test(token)) return null
  const [expires, random, id, mac] = token.split('.')
  return Number(expires) > Date.now() && equal(mac, sign('session', [expires, random, id].join('.')))
    ? id
    : null
}

export function validPortal(portal, data) {
  if (!Array.isArray(portal?.grants)) return false
  if (portal.library !== undefined && !validLibrary(portal.library, data)) return false
  if (portal.revision !== undefined && !/^[\w".:/+=-]{1,256}$/.test(portal.revision)) return false
  const active = new Set(data.students.filter((s) => !s.archived).map((s) => s.id))
  const ids = new Set()
  return portal.grants.every((grant) => {
    if (!grant || !active.delete(grant.studentId) || ids.has(grant.id)) return false
    ids.add(grant.id)
    return /^[\w-]{24}$/.test(grant.id) && /^[\w-]{43}$/.test(grant.digest)
  })
}

// Student access is a separate server-side capability, never part of a
// teacher snapshot, exported backup or offline copy.
export function retainedAccess(portal, data, restore = false) {
  if (!portal) return
  const active = new Set(data.students.filter((s) => !s.archived).map((s) => s.id))
  const grants = restore ? [] : portal.grants.filter((g) => active.has(g.studentId))
  const library = retainedLibrary(portal.library, data, restore)
  if (grants.length || library) return { grants, ...(library && { library }) }
}

// Explicit allowlists protect private fields added to the teacher model later.
export function studentView(data, grant) {
  const s = grant && data.students.find((row) => row.id === grant.studentId && !row.archived)
  if (!s) return null
  const today = day.format(new Date())
  const learning = s.learning && {
    level: s.learning.level,
    topics: s.learning.topics.map(({ id, title, state }) => ({ id, title, state })),
  }
  const slots = (rows) => rows.map(({ day, time, minutes }) => ({ day, time, minutes }))
  const rate = ({ date, fee, mode, size, discount }) => ({ date, fee, mode, size, discount })
  const student = {
    id: s.id,
    name: s.name,
    subject: s.subject,
    fee: s.fee,
    start: s.start,
    slots: slots(s.slots),
    schedules: s.schedules?.map((row) => ({ date: row.date, slots: slots(row.slots) })),
    rates: s.rates?.map(rate),
    skippedSlots: s.skippedSlots?.filter((key) => key.slice(0, 10) >= today),
    online: !!s.online,
    meeting: s.online ? s.meeting : undefined,
    learning,
  }
  const lessons = data.lessons
    .filter((l) => l.studentId === s.id)
    .map((l) => ({
      id: l.id,
      studentId: s.id,
      date: l.date,
      time: l.time,
      minutes: l.minutes,
      status: l.status,
      fee: l.fee,
      plan: l.plan && rate(l.plan),
      topic: l.status === 'held' ? l.topic : '',
      homework: l.status === 'held' ? l.homework : '',
      completed: l.status === 'held' && !!l.completed,
      online: !!l.online,
      meeting: l.online && l.status === 'planned' && l.date >= today ? l.meeting : undefined,
    }))
  const payments = data.payments
    .filter((p) => p.studentId === s.id)
    .map(({ id, studentId, date, amount, lessonId, refundOf }) => ({
      id,
      studentId,
      date,
      amount,
      lessonId,
      ...(refundOf && { refundOf }),
    }))
  return { students: [student], lessons, payments }
}
