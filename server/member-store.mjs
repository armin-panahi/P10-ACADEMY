import { get, head, put, BlobPreconditionFailedError } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { localFile } from './storage.mjs'

// A separate file from private academic records, backups and public content.
const path = 'membership/accounts-v1.json'
const fresh = () => ({ format: 1, users: [], challenges: [], limits: [] })
const validPhone = (v) => typeof v === 'string' && /^09\d{9}$/.test(v)
const validHash = (v) => typeof v === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(v)
const time = (v) => Number.isSafeInteger(v) && v > 0
const validKey = (k) => typeof k === 'string' && /^(path|article|course):[a-z0-9-]{1,64}$/.test(k)
const unique = (rows, key) => new Set(rows.map((row) => row[key])).size === rows.length

function validUser(u) {
  return (
    typeof u.id === 'string' &&
    validPhone(u.phone) &&
    typeof u.name === 'string' &&
    (u.link === null || validHash(u.link)) &&
    Array.isArray(u.sessions) &&
    u.sessions.length <= 5 &&
    u.sessions.every((s) => validHash(s.hash) && time(s.expires)) &&
    Array.isArray(u.saved) &&
    u.saved.length <= 180 &&
    unique(u.saved, 'key') &&
    u.saved.every((x) => validKey(x.key)) &&
    Array.isArray(u.paths) &&
    u.paths.length <= 60 &&
    unique(u.paths, 'key') &&
    u.paths.every(
      (x) =>
        validKey(x.key) &&
        x.key.startsWith('path:') &&
        Array.isArray(x.steps) &&
        x.steps.length <= 40 &&
        new Set(x.steps).size === x.steps.length &&
        x.steps.every(validHash),
    ) &&
    (u.study === undefined || (time(u.study?.day) && time(u.study.count))) &&
    Array.isArray(u.history) &&
    u.history.length <= 100 &&
    u.history.every(
      (x) =>
        typeof x.id === 'string' &&
        typeof x.title === 'string' &&
        Number.isInteger(x.points) &&
        time(x.time),
    )
  )
}

function validate(data) {
  if (
    !data ||
    data.format !== 1 ||
    !Array.isArray(data.users) ||
    !data.users.every(validUser) ||
    !unique(data.users, 'phone') ||
    !unique(data.users, 'id') ||
    !Array.isArray(data.challenges) ||
    !unique(data.challenges, 'phone') ||
    !data.challenges.every(
      (c) =>
        validPhone(c.phone) &&
        typeof c.id === 'string' &&
        time(c.expires) &&
        time(c.created) &&
        Number.isSafeInteger(c.attempts) &&
        (c.hash === null || validHash(c.hash)),
    ) ||
    !Array.isArray(data.limits) ||
    !data.limits.every((l) => validHash(l.key) && time(l.expires) && Number.isInteger(l.count))
  )
    throw new Error('Invalid member database')
  return data
}
function readLocal(file) {
  try {
    const existing = JSON.parse(readFileSync(file, 'utf8'))
    if (!existing?.revision) throw new Error('Invalid revision')
    return { data: validate(existing.data), revision: existing.revision }
  } catch (e) {
    if (e.code === 'ENOENT') return { data: fresh(), revision: null }
    throw e
  }
}
function writeLocal(file, data, revision) {
  if (readLocal(file).revision !== revision) return false
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const next = randomUUID()
  const tmp = file + '.' + next + '.local'
  try {
    writeFileSync(tmp, JSON.stringify({ data, revision: next }), { flag: 'wx', mode: 0o600 })
    renameSync(tmp, file)
  } finally {
    rmSync(tmp, { force: true })
  }
  return true
}

async function readBlob(retry = true) {
  const item = await get(path, {
    access: 'private',
    useCache: false,
    headers: { 'Accept-Encoding': 'identity' },
  })
  if (!item) return { data: fresh(), revision: null }
  const data = await new Response(item.stream).json()
  let revision = item.blob.etag
  if (revision?.startsWith('W/')) {
    const strong = (await head(path)).etag
    if (!strong?.startsWith('"') || revision !== 'W/' + strong) {
      if (retry) return readBlob(false)
      throw new Error('Inconsistent version')
    }
    revision = strong
  }
  if (!revision) throw new Error('Missing version')
  return { data: validate(data), revision }
}
async function writeBlob(data, revision) {
  try {
    await put(path, JSON.stringify(data), {
      access: 'private',
      contentType: 'application/json',
      addRandomSuffix: false,
      ...(revision ? { ifMatch: revision } : { allowOverwrite: false }),
    })
    return true
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError || (!revision && (await readBlob()).revision))
      return false
    throw e
  }
}

// Reapply only the requested change on conflict. Never send messages or set cookies
// inside this callback: one-time codes and new sessions are released only after CAS.
let pending = Promise.resolve()
export function members(change) {
  const local = localFile()
  if (!local) return transact(change)
  // Local requests can overlap while public course records are being read.
  const current = pending.then(() => transact(change, local + '.members.local'))
  pending = current.catch(() => {})
  return current
}

async function transact(change, file) {
  for (let n = 0; n < 5; n++) {
    const { data, revision } = file ? readLocal(file) : await readBlob()
    const now = Date.now()
    const before = data.challenges.length + data.limits.length
    data.challenges = data.challenges.filter((c) => c.expires > now)
    data.limits = data.limits.filter((l) => l.expires > now)
    const result = await change(data, now)
    if (!result.write && before === data.challenges.length + data.limits.length) return result
    validate(data)
    if (file ? writeLocal(file, data, revision) : await writeBlob(data, revision)) return result
  }
  throw new Error('Concurrent membership updates')
}
