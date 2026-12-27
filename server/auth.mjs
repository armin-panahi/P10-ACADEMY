import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto'
import { promisify } from 'node:util'
import { TOTP } from 'otpauth'

const derive = promisify(scrypt)
const lifetime = 7 * 24 * 60 * 60
const failures = new Map()
const attemptWindow = 10 * 60 * 1000
const nonce = () => randomBytes(18).toString('base64url')

function sign(value) {
  return createHmac('sha256', process.env.ADMIN_SECRET).update(value).digest('base64url')
}

function matches(a, b) {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
}

export function validPassword(password) {
  return (
    typeof password === 'string' &&
    password.length >= 12 &&
    password.length <= 128 &&
    /\S/.test(password)
  )
}

export function validAuth(auth) {
  if (!auth || typeof auth !== 'object' || !/^[\w-]{24}$/.test(auth.version)) return false
  if (auth.viewRevision !== undefined && !/^[\w".:/+=-]{1,256}$/.test(auth.viewRevision)) return false
  if (auth.password !== undefined && !/^[\w-]{24}\.[\w-]{43}$/.test(auth.password)) return false
  if (
    auth.factor !== undefined &&
    (!auth.password || !/^[\w-]{80}$/.test(auth.factor) || !Number.isSafeInteger(auth.lastStep))
  )
    return false
  return true
}

// Split the scrypt output so the stored password verifier cannot open the TOTP key.
async function credentials(password, salt = nonce()) {
  const key = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })
  return { password: salt + '.' + key.subarray(0, 32).toString('base64url'), key: key.subarray(32) }
}
function seal(secret, key) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  return Buffer.concat([iv, cipher.update(secret), cipher.final(), cipher.getAuthTag()]).toString(
    'base64url',
  )
}
function open(factor, key) {
  const bytes = Buffer.from(factor, 'base64url')
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
  decipher.setAuthTag(bytes.subarray(-16))
  return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]).toString()
}

function validStep(secret, code, lastStep) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null
  const timestamp = Date.now()
  const delta = new TOTP({ secret }).validate({ token: code, window: 1, timestamp })
  if (delta === null) return null
  const step = Math.floor(timestamp / 30000) + delta
  return step > lastStep ? step : null
}

// Limit expensive work before reading private storage. Only trust the platform's client IP on Vercel.
export function beginAttempt(req, scope = 'admin') {
  const address =
    (process.env.VERCEL && req.headers['x-vercel-forwarded-for']) || req.socket?.remoteAddress
  const key = scope + ':' + (address || 'unknown')
  const now = Date.now()
  const entry = failures.get(key)
  const count = entry && now < entry.until ? entry : { attempts: 0, until: now + attemptWindow }
  if (count.attempts >= 8) return { retry: Math.ceil((count.until - now) / 1000) }
  count.attempts++
  if (!entry && failures.size >= 4096) failures.delete(failures.keys().next().value)
  failures.set(key, count)
  return {
    success: () => failures.delete(key),
    // Asking for the second factor must neither burn a retry nor clear prior failures.
    challenge: () => {
      count.attempts--
    },
  }
}

export async function authorize(auth, body) {
  const login = body.action === 'login'
  const password = login ? body.password : body.currentPassword
  const deny = { error: login ? 'unauthorized' : 'wrong_password', status: login ? 401 : 403 }
  if (typeof password !== 'string' || password.length > 1024) return deny
  let credential
  if (auth?.password) {
    credential = await credentials(password, auth.password.split('.')[0])
    if (!matches(credential.password, auth.password)) return deny
  } else if (!matches(sign('login:' + password), sign('login:' + process.env.ADMIN_PASSWORD)))
    return deny

  const invalid = { error: 'invalid_data', status: 400 }
  const badCode = { error: 'wrong_code', status: 403 }
  const next = { ...auth, version: nonce() }
  switch (body.action) {
    case 'login': {
      if (!auth?.factor) return {}
      if (!body.code) return { error: 'totp_required', status: 428 }
      const step = validStep(open(auth.factor, credential.key), body.code, auth.lastStep)
      if (step === null) return badCode
      // Persist consumption via the same revision check as any write to reject replays.
      return { auth: { ...auth, lastStep: step } }
    }
    case 'restore':
      return {}
    case 'revoke':
      return { auth: next }
    case 'password': {
      if (!validPassword(body.newPassword) || body.newPassword === password) return invalid
      const changed = await credentials(body.newPassword)
      next.password = changed.password
      if (next.factor) next.factor = seal(open(next.factor, credential.key), changed.key)
      return { auth: next }
    }
    case 'enable2fa': {
      if (auth?.factor || typeof body.secret !== 'string' || !/^[A-Z2-7]{32}$/.test(body.secret))
        return invalid
      const step = validStep(body.secret, body.code, 0)
      if (step === null) return badCode
      credential ??= await credentials(password)
      next.password = credential.password
      next.factor = seal(body.secret, credential.key)
      next.lastStep = step
      return { auth: next }
    }
    case 'disable2fa': {
      if (!auth?.factor) return invalid
      if (validStep(open(auth.factor, credential.key), body.code, auth.lastStep) === null) return badCode
      delete next.factor
      delete next.lastStep
      return { auth: next }
    }
    default:
      return invalid
  }
}

function signature(payload) {
  const scope = cookieName() === 'p10-preview' ? 'preview-session:' : 'session:'
  return sign(scope + payload + ':' + process.env.ADMIN_PASSWORD)
}

function cookieName() {
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') return '__Host-p10'
  // Cookies are shared across ports on loopback. Keep the two local accounts separate.
  return process.env.P10_LOCAL_PREVIEW === '1' ? 'p10-preview' : 'p10'
}

export function sessionCookie(clear = false, auth) {
  const name = cookieName()
  const payload = Date.now() + lifetime * 1000 + '.' + nonce() + '.' + (auth?.version || 'initial')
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

export function sessionVersion(req) {
  const prefix = cookieName() + '='
  const token = req.headers.cookie
    ?.split(/;\s*/)
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length)
  if (!token || !/^\d{13}\.[\w-]{24}\.(initial|[\w-]{24})\.[\w-]{43}$/.test(token)) return null
  const [expires, random, version, mac] = token.split('.')
  return Number(expires) > Date.now() && matches(mac, signature([expires, random, version].join('.')))
    ? version
    : null
}
