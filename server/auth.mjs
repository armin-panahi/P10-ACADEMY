import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const lifetime = 7 * 24 * 60 * 60
const failures = new Map()
const attemptWindow = 10 * 60 * 1000

function sign(value) {
  return createHmac('sha256', process.env.ADMIN_SECRET).update(value).digest('base64url')
}

function matches(a, b) {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
}

// Each warm instance keeps a bounded set. Only trust the platform's client IP on Vercel.
export function login(req, password) {
  const key = (process.env.VERCEL && req.headers['x-vercel-forwarded-for']) || req.socket.remoteAddress
  const now = Date.now()
  const entry = failures.get(key)
  const count = entry && now < entry.until ? entry : { attempts: 0, until: now + attemptWindow }
  if (count.attempts >= 8) return { retry: Math.ceil((count.until - now) / 1000) }
  if (
    typeof password !== 'string' ||
    password.length > 1024 ||
    !matches(sign('login:' + password), sign('login:' + process.env.ADMIN_PASSWORD))
  ) {
    count.attempts++
    if (failures.size >= 4096) failures.delete(failures.keys().next().value)
    failures.set(key, count)
    return { denied: true }
  }
  failures.delete(key)
  return { ok: true }
}

// Rotate either environment variable to revoke existing sessions.
function signature(payload) {
  return sign('session:' + payload + ':' + process.env.ADMIN_PASSWORD)
}

function cookieName() {
  return process.env.VERCEL || process.env.NODE_ENV === 'production' ? '__Host-p10' : 'p10'
}

export function sessionCookie(clear = false) {
  const name = cookieName()
  const payload = Date.now() + lifetime * 1000 + '.' + randomBytes(18).toString('base64url')
  const value = clear ? '' : payload + '.' + signature(payload)
  return (
    name +
    '=' +
    value +
    '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
    (clear ? 0 : lifetime) +
    (name.startsWith('__Host-') ? '; Secure' : '')
  )
}

export function authenticated(req) {
  const prefix = cookieName() + '='
  const token = req.headers.cookie
    ?.split(/;\s*/)
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length)
  if (!token || !/^\d{13}\.[\w-]{24}\.[\w-]{43}$/.test(token)) return false
  const [expires, nonce, mac] = token.split('.')
  return Number(expires) > Date.now() && matches(mac, signature(expires + '.' + nonce))
}
