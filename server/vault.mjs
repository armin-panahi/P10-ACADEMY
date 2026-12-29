import { del, get, put } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual, promisify } from 'node:util'
import { gzip, gunzip } from 'node:zlib'
import { validData } from './validate.mjs'

const compress = promisify(gzip)
const decompress = promisify(gunzip)
const lifetime = 30 * 24 * 60 * 60 * 1000
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran' })
const byteSize = (value) => Buffer.byteLength(JSON.stringify(value))
const sections = ['backups', 'snapshot', 'history', 'trash']
const empty = () => ({ backups: [], history: [], trash: [] })
const fresh = (row, now) => Date.parse(row.at) > now - lifetime
const kinds = ['student', 'lesson', 'payment']

export const validVaultId = (id) =>
  typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)

function location(id, file) {
  if (!validVaultId(id)) throw new Error('Invalid recovery identifier')
  const name = id + '.json.gz'
  return file ? join(file + '.vault', name) : 'academy/recovery/' + name
}

// Each generation belongs to exactly one candidate data write. The primary
// record only points at a fully uploaded, private generation. A failed
// compare-and-swap can never advance the visible history or the trash.
export async function writeVault(id, vault, file) {
  const path = location(id, file)
  const content = Buffer.from(JSON.stringify(vault))
  if (content.length > 96_000_000) throw new RangeError('Recovery capacity exceeded')
  const bytes = await compress(content, { level: 4 })
  if (file) {
    await mkdir(file + '.vault', { recursive: true, mode: 0o700 })
    await writeFile(path, bytes, { flag: 'wx', mode: 0o600 })
  } else {
    await put(path, bytes, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: 'application/gzip',
    })
  }
}

export async function readVault(id, file) {
  if (id === undefined) return empty()
  const path = location(id, file)
  let bytes
  if (file) {
    bytes = await readFile(path)
  } else {
    const result = await get(path, {
      access: 'private',
      useCache: false,
      headers: { 'Accept-Encoding': 'identity' },
    })
    if (!result?.stream) throw new Error('Recovery generation unavailable')
    bytes = await new Response(result.stream).arrayBuffer()
  }
  const raw = await decompress(bytes, { maxOutputLength: 96_000_000 })
  const vault = JSON.parse(raw.toString('utf8'))
  if (!Array.isArray(vault.backups) || !Array.isArray(vault.history) || !Array.isArray(vault.trash))
    throw new Error('Invalid recovery data')
  return vault
}

export async function discardVault(id, file) {
  if (!id) return
  const path = location(id, file)
  // A cleanup error must not report a successful data commit as failed.
  try {
    if (file) await rm(path, { force: true })
    else await del(path)
  } catch (error) {
    console.error('Recovery cleanup failed', error?.name)
  }
}

function changes(before, after, at, erased) {
  const events = []
  for (const kind of kinds) {
    const original = new Map(before[kind + 's'].map((row) => [row.id, row]))
    const current = new Map(after[kind + 's'].map((row) => [row.id, row]))
    for (const key of new Set([...original.keys(), ...current.keys()])) {
      const previous = original.get(key) ?? null
      const next = current.get(key) ?? null
      const studentId = kind === 'student' ? key : (previous ?? next).studentId
      if (erased.has(studentId) || isDeepStrictEqual(previous, next)) continue
      events.push({
        id: randomUUID(),
        at,
        kind,
        studentId,
        action: !previous ? 'create' : next ? 'edit' : 'delete',
        before: previous,
        after: next,
      })
    }
  }
  return events
}

function purge(data, erased) {
  if (!erased.size) return data
  return {
    students: data.students.filter((s) => !erased.has(s.id)),
    lessons: data.lessons.filter((l) => !erased.has(l.studentId)),
    payments: data.payments.filter((p) => !erased.has(p.studentId)),
  }
}

function versions(backups, before, after, erased, now) {
  const current = { id: randomUUID(), at: new Date(now).toISOString(), data: after }
  const rows = [current]
  // Capture pre-upgrade data before the very first write too.
  const previous = backups[0]
  if (
    before.students.length &&
    (!previous || !fresh(previous, now) || !isDeepStrictEqual(previous.data, before))
  )
    rows.push({ id: randomUUID(), at: new Date(now - 1).toISOString(), data: before })
  rows.push(...backups)
  const retained = []
  const dates = new Set()
  let budget = 32_000_000
  for (const row of rows) {
    if (!fresh(row, now)) continue
    const date = day.format(new Date(row.at))
    if (retained.length >= 10 && dates.has(date)) continue
    const data = purge(row.data, erased)
    if (erased.size && isDeepStrictEqual(data, retained.at(-1)?.data)) continue
    budget -= byteSize(data)
    if (budget < 0) break
    retained.push({ ...row, data })
    dates.add(date)
  }
  return retained
}

export function updateVault(vault, before, after, restoring = false, now = Date.now()) {
  const at = new Date(now).toISOString()
  const expiresAt = new Date(now + lifetime).toISOString()
  // Permanently deleting a student is distinct from replacing the database
  // with an administrator's backup. A replacement needs a rollback point.
  const students = new Set(after.students.map((s) => s.id))
  const erased = new Set(
    restoring ? [] : before.students.filter((s) => !students.has(s.id)).map((s) => s.id),
  )
  const events = changes(before, after, at, erased)
  const history = []
  let budget = 8_000_000
  for (const row of [...events, ...vault.history]) {
    if (!fresh(row, now) || erased.has(row.studentId)) continue
    budget -= byteSize(row)
    if (history.length >= 1000 || budget < 0) break
    history.push(row)
  }

  const linked = new Map()
  const following = new Map()
  const last = new Map()
  for (const p of before.payments) {
    const previous = last.get(p.studentId)
    if (previous) following.set(previous, p.id)
    last.set(p.studentId, p.id)
    if (!p.lessonId) continue
    if (!linked.has(p.lessonId)) linked.set(p.lessonId, [])
    linked.get(p.lessonId).push(p)
  }
  const removed = events
    .filter((e) => e.action === 'delete' && e.kind !== 'student' && students.has(e.studentId))
    .map((e) => {
      if (e.kind === 'payment') return { ...e, expiresAt, beforeNextId: following.get(e.before.id) }
      const links = (linked.get(e.before.id) ?? []).filter((p) => p.studentId === e.studentId)
      return { ...e, expiresAt, links }
    })
  const live = {
    lesson: new Set(after.lessons.map((l) => l.id)),
    payment: new Set(after.payments.map((p) => p.id)),
  }
  const trash = vault.trash.filter(
    (e) => fresh(e, now) && !erased.has(e.studentId) && !live[e.kind].has(e.before.id),
  )
  return {
    backups: versions(vault.backups, before, after, erased, now),
    history,
    trash: [...removed, ...trash],
  }
}

function summary({ id, at, data }) {
  return {
    id,
    at,
    students: data.students.length,
    lessons: data.lessons.length,
    payments: data.payments.length,
  }
}

// The server owns every generation ID. No request can select a storage path.
export function vaultPage(vault, { section, offset = 0, id }, send, now = Date.now()) {
  if (!sections.includes(section) || !Number.isSafeInteger(offset) || offset < 0)
    return send(400, 'invalid_data')
  if (section === 'snapshot') {
    if (!validVaultId(id)) return send(400, 'invalid_data')
    const row = vault.backups.find((v) => v.id === id && fresh(v, now))
    if (!row) return send(404, 'not_found')
    if (!validData(row.data)) return send(503, 'unavailable')
    return send(200, { id, at: row.at, data: row.data })
  }
  const rows = vault[section].filter((e) => fresh(e, now))
  const items = []
  let budget = 4_000_000
  for (const row of rows.slice(offset, offset + 20)) {
    const item = section === 'backups' ? summary(row) : row
    budget -= byteSize(item)
    if (budget < 0) {
      if (!items.length) return send(413, 'too_large')
      break
    }
    items.push(item)
  }
  const next = offset + items.length
  return send(200, { items, total: rows.length, next: next < rows.length ? next : null })
}
