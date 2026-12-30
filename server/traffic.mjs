import { get, head, put, BlobPreconditionFailedError } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { localFile } from './storage.mjs'
import { publicSite } from './site-model.mjs'
import { readSite } from './site-store.mjs'

// Only Tehran calendar days and bounded counters. No visitor or session records.
const path = 'website/traffic-v1.json'
const format = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran' })
const fixed = new Set([
  'home',
  'magazine',
  'about',
  'contact',
  'privacy',
  'terms',
  'practice',
  'request:consult',
  'request:class',
  'request:course',
])
const content = /^(course|path|preview|article):[a-z0-9]+(-[a-z0-9]+)*$/
const validKey = (key) =>
  typeof key === 'string' && key.length <= 72 && (fixed.has(key) || content.test(key))

export const validBatch = (keys) =>
  Array.isArray(keys) && keys.length > 0 && keys.length <= 8 && keys.every(validKey)

let cached
async function titles(fresh = false) {
  if (!fresh && !localFile() && cached?.expires > Date.now()) return cached.labels
  const site = publicSite((await readSite()).site)
  const labels = {}
  for (const [type, items] of [
    ['course', site.courses],
    ['article', site.articles],
    ['path', site.paths],
    ['preview', site.paths],
  ]) {
    for (const item of items) labels[type + ':' + item.slug] = item.title
  }
  if (!localFile()) cached = { expires: Date.now() + 60_000, labels }
  return labels
}

export function recentDays(days, today) {
  const since = new Date(Date.parse(today) - 29 * 86400000).toISOString().slice(0, 10)
  const record = (value) => value && typeof value === 'object' && !Array.isArray(value)
  if (!record(days)) throw new Error('Invalid traffic data')
  const result = {}
  for (const [day, counts] of Object.entries(days)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || !record(counts)) throw new Error('Invalid day')
    if (day < since || day > today) continue
    for (const [key, n] of Object.entries(counts)) {
      if (!validKey(key) || !Number.isSafeInteger(n) || n < 1) throw new Error('Invalid counter')
    }
    result[day] = { ...counts }
  }
  return result
}

function readLocal(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw error
  }
}

function writeLocal(file, days) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const temp = file + '.' + randomUUID() + '.local'
  try {
    writeFileSync(temp, JSON.stringify(days), { flag: 'wx', mode: 0o600 })
    renameSync(temp, file)
  } finally {
    rmSync(temp, { force: true })
  }
}

async function readBlob() {
  const result = await get(path, {
    access: 'private',
    useCache: false,
    headers: { 'Accept-Encoding': 'identity' },
  })
  if (!result) return { days: {}, etag: null }
  const days = await new Response(result.stream).json()
  let etag = result.blob.etag
  if (etag?.startsWith('W/')) {
    const meta = await head(path)
    if (!meta?.etag?.startsWith('"') || 'W/' + meta.etag !== etag)
      throw new Error('Traffic changed while reading')
    etag = meta.etag
  }
  if (!etag) throw new Error('Missing traffic revision')
  return { days, etag }
}

function increment(days, today, keys) {
  const counts = (days[today] ??= {})
  for (const key of keys) counts[key] = (counts[key] || 0) + 1
}

async function update(keys) {
  const today = format.format(Date.now())
  const labels = keys.every((key) => fixed.has(key)) ? {} : await titles()
  // Accept only actual published slugs. Never retain arbitrary strings from a client.
  const valid = keys.filter((key) => fixed.has(key) || Object.hasOwn(labels, key))
  if (!valid.length) return
  const local = localFile()
  if (local) {
    const file = local + '.traffic.local'
    const days = recentDays(readLocal(file), today)
    increment(days, today, valid)
    writeLocal(file, days)
    return
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const { days: raw, etag } = await readBlob()
    const days = recentDays(raw, today)
    increment(days, today, valid)
    try {
      await put(path, JSON.stringify(days), {
        access: 'private',
        addRandomSuffix: false,
        contentType: 'application/json',
        ttlDays: 30,
        ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
      })
      return
    } catch (error) {
      if (!(error instanceof BlobPreconditionFailedError) && (etag || !(await readBlob()).etag))
        throw error
      await delay(50 * (1 + attempt) + Math.random() * 80)
    }
  }
  throw new Error('Concurrent traffic updates')
}

// Merge bursts within each running function. Await persistence before responding.
let pending,
  writing = Promise.resolve()
export function countTraffic(keys) {
  if (!validBatch(keys)) throw new Error('Invalid events')
  if (localFile()) return update(keys)
  if (!pending) {
    const group = []
    const saved = writing.then(async () => {
      await delay(160)
      pending = undefined
      await update(group)
    })
    pending = { group, saved }
    writing = saved.catch(() => {})
  }
  pending.group.push(...keys)
  return pending.saved
}

export async function trafficReport() {
  const local = localFile()
  const today = format.format(Date.now())
  const days = recentDays(
    local ? readLocal(local + '.traffic.local') : (await readBlob()).days,
    today,
  )
  return { today, days, labels: await titles(true) }
}
