import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { beginAttempt, sessionVersion } from '../server/auth.mjs'
import { localFile, readData } from '../server/storage.mjs'
import { members } from '../server/member-store.mjs'
import { normalizeRequest } from '../server/requests.mjs'
import { publicSite } from '../server/site-model.mjs'
import { readSite } from '../server/site-store.mjs'

const minute = 60_000
const lifetime = 7 * 86400
const limit = 4096
const teacherActions = ['manage', 'issue', 'dismiss', 'link']
const result = (body, write = false) => ({ body, write, status: 200 })
const bad = (error = 'invalid_data', status = 400, write = false) => ({
  body: { error },
  status,
  write,
})
const digest = (scope, value) =>
  createHmac('sha256', process.env.ADMIN_SECRET)
    .update('p10-public:' + scope + ':' + value)
    .digest('base64url')
const name = () =>
  !localFile()
    ? '__Host-p10-member'
    : process.env.P10_LOCAL_PREVIEW === '1'
      ? 'p10-member-preview'
      : 'p10-member'
const cookie = (token) =>
  name() +
  '=' +
  token +
  '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
  (token ? lifetime : 0) +
  (localFile() ? '' : '; Secure')
function session(req) {
  const token = req.headers.cookie
    ?.split(/;\s*/)
    .find((part) => part.startsWith(name() + '='))
    ?.slice(name().length + 1)
  return /^[\w-]{43}$/.test(token || '') ? digest(name(), token) : null
}
const keys = (obj, ...allowed) => Object.keys(obj).every((k) => allowed.includes(k) || k === 'action')
// Step positions change when the teacher edits the roadmap. Preserve checks
// across reordering and description edits. Replacing a title starts a new step.
function stepIds(item) {
  const seen = new Map()
  return item.steps.map(([title]) => {
    const occurrence = seen.get(title) || 0
    seen.set(title, occurrence + 1)
    return createHash('sha256')
      .update(JSON.stringify([item.slug, title, occurrence]))
      .digest('base64url')
  })
}
// Preserve streaks independently of the 100 most recent exercise attempts.
// Only the last active Tehran calendar day and run length need to be retained.
const tehran = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran' })
const calendarDay = (time) => Date.parse(tehran.format(time)) / 86400_000
function studyRun({ study, history }) {
  if (study || !history.length) return study
  // Accounts created before streak tracking have timestamps only for practices.
  const days = new Set(history.map(({ time }) => calendarDay(time)))
  const day = Math.max(...days)
  let count = 1
  while (days.has(day - count)) count++
  return { day, count }
}
function recordActivity(user, now) {
  const day = calendarDay(now)
  const previous = studyRun(user)
  if (previous?.day >= day) return
  user.study = { day, count: previous?.day === day - 1 ? previous.count + 1 : 1 }
}

// Resolve titles and step counts from currently published content. A teacher can
// unpublish or rename a resource after a member saves it.
async function publicUser(user, catalog) {
  const { phone, name, saved, paths, history } = user
  const base = { phone, name, history, study: studyRun(user) }
  if (!saved.length && !paths.length) return { ...base, saved, paths }
  const items = catalog || (await readCatalog())
  const bookmarks = saved
    .filter((x) => items.has(x.key))
    .map(({ key }) => ({ key, title: items.get(key).title }))
  const progress = []
  for (const { key, steps } of paths) {
    const item = items.get(key)
    if (!item) continue
    const ids = stepIds(item)
    const total = ids.length
    const done = ids.flatMap((id, i) => (steps.includes(id) ? [i] : []))
    if (done.length) progress.push({ key, title: item.title, total, steps: done })
  }
  return { ...base, saved: bookmarks, paths: progress }
}
const normalizePhone = (phone) => normalizeRequest({ phone, course: 'otp', name: 'user' })?.phone
function label(text) {
  if (
    typeof text !== 'string' ||
    text.length > 90 ||
    /[\p{C}\p{Zl}\p{Zp}<>]/u.test(text.replaceAll('\u200c', ''))
  )
    return ''
  const clean = text.normalize('NFC').trim().replace(/\s+/gu, ' ')
  return clean.length <= 90 && /\p{L}/u.test(clean) ? clean : ''
}
async function input(req) {
  let raw = req.body
  if (raw === undefined) {
    const chunks = []
    let length = 0
    for await (const part of req) {
      length += part.length
      if (length > limit) return 'large'
      chunks.push(part)
    }
    raw = Buffer.concat(chunks)
  }
  if (typeof raw !== 'string' && !Buffer.isBuffer(raw)) raw = JSON.stringify(raw)
  if (Buffer.byteLength(raw) > limit) return 'large'
  return JSON.parse(raw.toString())
}
const codeLifetime = 5 * minute
function issue(challenge, now) {
  const code = String(randomInt(100000, 1000000))
  challenge.hash = digest('otp', challenge.id + ':' + challenge.phone + ':' + code)
  challenge.expires = now + codeLifetime
  return code
}
function start(data, now, phone, sms) {
  const key = digest('rate', phone)
  const prior = data.challenges.find((c) => c.phone === phone)
  const response = { delivery: sms ? 'sms' : 'teacher' }
  if (prior && (!sms || now - prior.created < minute)) return result(response)
  let window = data.limits.find((x) => x.key === key)
  if (window?.count >= 4 || data.challenges.length >= 500 || data.limits.length >= 1500)
    return bad('rate_limit', 429)
  if (!window) {
    window = { key, count: 0, expires: now + 60 * minute }
    data.limits.push(window)
  }
  window.count++
  const challenge = {
    id: randomUUID(),
    phone,
    created: now,
    expires: now + 86400_000,
    hash: null,
    attempts: 0,
  }
  data.challenges = data.challenges.filter((c) => c.phone !== phone)
  data.challenges.push(challenge)
  return {
    ...result(response, true),
    sms: sms ? { phone, code: issue(challenge, now), id: challenge.id } : null,
  }
}
async function verify(data, now, phone, code) {
  const challenge = data.challenges.find((c) => c.phone === phone)
  if (!challenge?.hash) return bad('wrong_code', 403)
  const hash = digest('otp', challenge.id + ':' + phone + ':' + code)
  if (!timingSafeEqual(Buffer.from(hash), Buffer.from(challenge.hash))) {
    if (++challenge.attempts >= 5) data.challenges = data.challenges.filter((c) => c !== challenge)
    return bad('wrong_code', 403, true)
  }
  data.challenges = data.challenges.filter((c) => c !== challenge)
  let user = data.users.find((u) => u.phone === phone)
  if (!user) {
    user = {
      id: randomUUID(),
      phone,
      name: '',
      link: null,
      sessions: [],
      saved: [],
      paths: [],
      history: [],
    }
    data.users.push(user)
  }
  const token = randomBytes(32).toString('base64url')
  user.sessions = user.sessions.filter((s) => s.expires > now).slice(-4)
  user.sessions.push({ hash: digest(name(), token), expires: now + lifetime * 1000 })
  return { ...result({ member: await publicUser(user) }, true), token }
}
function teacher(data, now, body, students, sms) {
  if (body.action === 'manage') {
    const byHash = new Map(students.map((s) => [digest('link', s.id), s.id]))
    return result({
      manual: !sms,
      requests: data.challenges
        .filter((c) => !c.hash)
        .map(({ id, phone, created }) => ({ id, phone, created })),
      users: data.users.map(({ id, name, phone, link }) => ({
        id,
        name,
        phone,
        studentId: byHash.get(link) || null,
      })),
    })
  }
  if (body.action === 'link') {
    const user = data.users.find((u) => u.id === body.id)
    if (!user || body.confirm !== true || !keys(body, 'id', 'studentId', 'confirm')) return bad()
    if (body.studentId === null) user.link = null
    else {
      if (!students.some((s) => s.id === body.studentId && !s.archived)) return bad()
      const link = digest('link', body.studentId)
      if (
        (user.link && user.link !== link && students.some((s) => digest('link', s.id) === user.link)) ||
        data.users.some((u) => u !== user && u.link === link)
      )
        return bad('already_linked', 409)
      user.link = link
    }
    return result({ ok: true }, true)
  }
  const c = data.challenges.find((c) => c.id === body.id && !c.hash)
  if (!c) return bad('gone', 409)
  if (body.action === 'dismiss') {
    data.challenges = data.challenges.filter((item) => item !== c)
    return result({ ok: true }, true)
  }
  if (body.confirm !== true || sms) return bad()
  return result({ code: issue(c, now), phone: c.phone, expires: c.expires }, true)
}
async function readCatalog() {
  const site = publicSite((await readSite()).site)
  const items = new Map()
  for (const type of ['course', 'article', 'path']) {
    for (const item of site[type + 's']) items.set(type + ':' + item.slug, item)
  }
  return items
}
async function update(user, body, now) {
  let catalog
  if (body.action === 'profile') {
    const name = label(body.name)
    if (!keys(body, 'name') || !name || name.length < 2) return bad()
    user.name = name
  } else if (body.action === 'save') {
    if (typeof body.saved !== 'boolean' || !keys(body, 'key', 'saved')) return bad()
    catalog = await readCatalog()
    const saved = user.saved.filter((x) => x.key !== body.key && catalog.has(x.key))
    if (body.saved) {
      const item = catalog.get(body.key)
      if (!item || saved.length >= 180) return bad()
      saved.unshift({ key: body.key })
    }
    user.saved = saved
  } else if (body.action === 'progress') {
    catalog = await readCatalog()
    const item = catalog.get(body.key)
    if (
      !body.key.startsWith('path:') ||
      !item ||
      !keys(body, 'key', 'step', 'done', 'stepTitle') ||
      typeof body.done !== 'boolean' ||
      !Number.isInteger(body.step) ||
      body.step < 0 ||
      body.step >= item.steps.length
    )
      return bad()
    if (body.stepTitle !== undefined && item.steps[body.step][0] !== body.stepTitle) return bad()
    const ids = stepIds(item)
    const current = ids[body.step]
    const progress = user.paths.find((x) => x.key === body.key)
    if (body.done && !progress?.steps.includes(current)) recordActivity(user, now)
    const steps = (progress?.steps || []).filter((id) => ids.includes(id) && id !== current)
    if (body.done) steps.push(current)
    user.paths = user.paths.filter((x) => x.key !== body.key && catalog.has(x.key))
    if (steps.length) user.paths.unshift({ key: body.key, steps })
  } else if (body.action === 'practice') {
    const { id, points } = body
    const title = label(body.title)
    if (
      !keys(body, 'id', 'title', 'points') ||
      !title ||
      typeof id !== 'string' ||
      !/^[\w.:-]{1,80}$/.test(id) ||
      !Number.isInteger(points) ||
      points < 0 ||
      points > 1000
    )
      return bad()
    // These are self-reported practice summaries, never grades or course permissions.
    recordActivity(user, now)
    user.history.unshift({ id, title, points, time: now })
    user.history.length = Math.min(100, user.history.length)
  } else return bad()
  return result({ member: await publicUser(user, catalog) }, true)
}
async function handle(req, body) {
  const { action } = body
  const sms = Boolean(process.env.P10_SMS_URL && process.env.P10_SMS_TOKEN)
  if (teacherActions.includes(action)) {
    const version = sessionVersion(req)
    if (!version) return bad('unauthorized', 401)
    const state = await readData()
    if (version !== (state.auth?.version || 'initial')) return bad('unauthorized', 401)
    return members((data, now) => teacher(data, now, body, state.data.students, sms))
  }
  if (action === 'start' || action === 'verify') {
    const phone = normalizePhone(body.phone)
    if (!phone || !keys(body, 'phone', ...(action === 'verify' ? ['code'] : []))) return bad()
    const attempts = beginAttempt(req, 'members-' + action)
    if (attempts.retry) return bad('rate_limit', 429)
    if (action === 'verify') {
      if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) return bad()
      const value = await members((data, now) => verify(data, now, phone, body.code))
      if (value.token) attempts.success()
      return value
    }
    const value = await members((data, now) => start(data, now, phone, sms))
    if (value.sms) {
      try {
        const url = new URL(process.env.P10_SMS_URL)
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error()
        const response = await fetch(url, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + process.env.P10_SMS_TOKEN,
          },
          body: JSON.stringify({ phone, code: value.sms.code, expiresIn: 300 }),
        })
        if (!response.ok) throw new Error()
      } catch {
        await members((data) => {
          data.challenges = data.challenges.filter((c) => c.id !== value.sms.id)
          return result({}, true)
        })
        return bad('delivery_failed', 503)
      }
    }
    return value
  }
  const token = session(req)
  const guest =
    action === 'me'
      ? result({ member: null, delivery: sms ? 'sms' : 'teacher' })
      : action === 'logout'
        ? { ...result({ ok: true }), token: '' }
        : bad('unauthorized', 401)
  if (!token) return guest
  if (action === 'save' || action === 'progress') {
    if (typeof body.key !== 'string' || !/^(course|path|article):[a-z0-9-]{1,64}$/.test(body.key))
      return bad()
  }
  return members(async (data, now) => {
    const user = data.users.find((u) => u.sessions.some((s) => s.expires > now && s.hash === token))
    if (!user) return guest
    if (action === 'me') return result({ member: await publicUser(user) })
    if (action === 'logout') {
      user.sessions = user.sessions.filter((s) => s.hash !== token)
      return { ...result({ ok: true }, true), token: '' }
    }
    return update(user, body, now)
  })
}
export default async function member(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  function send(status, body) {
    res.statusCode = status
    res.end(JSON.stringify(body))
  }
  const post = req.method === 'POST'
  if (!post && req.method !== 'GET') return send(405, { error: 'method' })
  const { host, origin } = req.headers
  if (
    !host ||
    ((post || origin !== undefined) &&
      origin !== 'https://' + host &&
      !(localFile() && origin === 'http://' + host))
  )
    return send(403, { error: 'origin' })
  if (!(process.env.ADMIN_SECRET?.length >= 32 && process.env.ADMIN_PASSWORD?.length >= 12))
    return send(503, { error: 'unavailable' })
  try {
    let body = { action: 'me' }
    if (post) {
      if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
        return send(415, { error: 'content_type' })
      if (Number(req.headers['content-length']) > limit) return send(413, { error: 'too_large' })
      body = await input(req).catch(() => null)
      if (body === 'large') return send(413, { error: 'too_large' })
      if (typeof body?.action !== 'string') return send(400, { error: 'invalid_data' })
    }
    const value = await handle(req, body)
    if (typeof value.token === 'string') res.setHeader('Set-Cookie', cookie(value.token))
    if (value.status === 429) res.setHeader('Retry-After', '600')
    return send(value.status, value.body)
  } catch {
    return send(503, { error: 'unavailable' })
  }
}
