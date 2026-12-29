import { get, head, put, BlobPreconditionFailedError } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { localFile } from './storage.mjs'

// Keep public submissions out of academic records, their backups, and offline sync.
const path = 'membership/requests-v1.json'
const retentionDays = 60
const lifetime = retentionDays * 86400000
const capacity = 500
const fields = ['name', 'course', 'phone', 'website']
export const validRequestId = (id) =>
  typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)

function label(value, maxLength) {
  if (typeof value !== 'string' || value.length > maxLength) return ''
  // Allow the Persian half-space, but reject hidden direction overrides, controls and tags.
  if (/[\p{C}\p{Zl}\p{Zp}<>]/u.test(value.replaceAll('\u200c', ''))) return ''
  const clean = value.trim().replace(/\s+/gu, ' ').normalize('NFC')
  return clean.length <= maxLength ? clean : ''
}

export function normalizeRequest(body) {
  if (!Object.keys(body).every((key) => fields.includes(key))) return null
  if (body.website !== undefined && body.website !== '') return null
  const name = label(body.name, 80)
  const course = label(body.course, 100)
  if (!/\p{L}.*\p{L}/u.test(name) || !/[\p{L}\p{N}]/u.test(course)) return null
  if (typeof body.phone !== 'string' || body.phone.length > 32) return null
  const phone = body.phone
    .replace(/[۰-۹٠-٩]/g, (c) => String(c.charCodeAt(0) & 15))
    .replace(/[ ()-]/g, '')
    .replace(/^(?:(?:\+|00)?98)?(?=9\d{9}$)/, '0')
  if (!/^09\d{9}$/.test(phone)) return null
  return { name, phone, course }
}

function validRow(row) {
  if (!row || !validRequestId(row.id) || typeof row.createdAt !== 'string') return false
  const time = Date.parse(row.createdAt)
  if (!Number.isFinite(time) || new Date(time).toISOString() !== row.createdAt) return false
  const { name, phone, course } = row
  const clean = normalizeRequest({ name, phone, course })
  return (
    Object.keys(row).length === 5 &&
    clean !== null &&
    clean.name === name &&
    clean.phone === phone &&
    clean.course === course
  )
}

function readLocal(file) {
  try {
    const stored = JSON.parse(readFileSync(file, 'utf8'))
    if (!stored || !validRequestId(stored.revision)) throw new Error('Invalid membership revision')
    return stored
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

function writeLocal(file, revision, requests) {
  if (readLocal(file)?.revision !== revision) return false
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const next = { revision: randomUUID(), requests }
  const temp = file + '.' + next.revision + '.local'
  try {
    writeFileSync(temp, JSON.stringify(next), { flag: 'wx', mode: 0o600 })
    renameSync(temp, file)
    return true
  } finally {
    rmSync(temp, { force: true })
  }
}

async function readBlob(retry = true) {
  const response = await get(path, {
    access: 'private',
    useCache: false,
    headers: { 'Accept-Encoding': 'identity' },
  })
  if (!response) return null
  const requests = await new Response(response.stream).json()
  let revision = response.blob.etag
  if (revision.startsWith('W/')) {
    const meta = await head(path)
    if (!meta.etag?.startsWith('"')) throw new Error('Missing membership revision')
    if (revision !== 'W/' + meta.etag) {
      // Another writer may have committed between the compressed GET and head.
      // Never pair the previous body with the next writer's strong ETag.
      if (retry) return readBlob(false)
      throw new Error('Membership revision changed during read')
    }
    revision = meta.etag
  }
  return { revision, requests }
}

async function writeBlob(revision, requests) {
  try {
    await put(path, JSON.stringify(requests), {
      access: 'private',
      addRandomSuffix: false,
      contentType: 'application/json',
      // Even if the inbox goes idle forever, expire the entire object after the last write.
      ttlDays: retentionDays,
      ...(revision ? { ifMatch: revision } : { allowOverwrite: false }),
    })
    return true
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError) return false
    if (!revision && (await readBlob())) return false
    throw error
  }
}

// Apply expiry on every access. Recompute after a racing add, deletion or cleanup.
export async function inbox({ submission, remove } = {}) {
  const local = localFile()
  const file = local && local + '.requests.local'
  for (let attempt = 0; attempt < 4; attempt++) {
    const state = file ? readLocal(file) : await readBlob()
    const rows = state === null ? [] : state.requests
    if (
      !Array.isArray(rows) ||
      rows.length > capacity ||
      !rows.every(validRow) ||
      (state !== null && !state.revision)
    )
      throw new Error('Invalid membership storage')
    const now = Date.now()
    const requests = rows.filter((r) => r.id !== remove && Date.parse(r.createdAt) > now - lifetime)
    let changed = requests.length !== rows.length
    if (submission) {
      if (requests.length >= capacity) throw new Error('Membership storage full')
      const { name, phone, course } = submission
      const duplicate = requests.some(
        (r) => r.phone === phone && r.name === name && r.course.toLowerCase() === course.toLowerCase(),
      )
      if (!duplicate) {
        requests.unshift({
          id: randomUUID(),
          name,
          phone,
          course,
          createdAt: new Date(now).toISOString(),
        })
        changed = true
      }
    }
    if (!changed) return requests
    const saved = file
      ? writeLocal(file, state?.revision, requests)
      : await writeBlob(state?.revision, requests)
    if (saved) return requests
  }
  throw new Error('Concurrent membership changes')
}
