import { get, head, put, BlobPreconditionFailedError } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { localFile } from './storage.mjs'
import { defaultSite, validSite } from './site-model.mjs'

const pathname = 'website/site-v1.json'
const fresh = () => ({ revision: 'new', site: defaultSite() })

function checked(value) {
  if (
    !value ||
    typeof value.revision !== 'string' ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value.revision) ||
    !validSite(value.site)
  )
    throw new Error('Invalid public site document')
  return { site: value.site, revision: value.revision }
}
function readLocal(file) {
  try {
    return checked(JSON.parse(readFileSync(file, 'utf8')))
  } catch (e) {
    if (e.code === 'ENOENT') return fresh()
    throw e
  }
}

// The public revision is an opaque content ID. Never accept a raw Blob ETag from a client.
async function readBlob(forUpdate = false, retry = true) {
  const res = await get(pathname, {
    access: 'private',
    useCache: false,
    headers: { 'Accept-Encoding': 'identity' },
  })
  if (!res) return { state: fresh(), etag: null }
  const state = checked(await new Response(res.stream).json())
  let etag = res.blob.etag
  if (forUpdate) {
    if (etag?.startsWith('W/')) {
      const meta = await head(pathname)
      if (!meta?.etag?.startsWith('"')) throw new Error('No strong validator')
      if ('W/' + meta.etag !== etag) {
        if (retry) return readBlob(true, false)
        throw new Error('Concurrent site update')
      }
      etag = meta.etag
    }
    if (!etag) throw new Error('Missing Blob validator')
  }
  return { state, etag }
}

export async function readSite() {
  const local = localFile()
  return local ? readLocal(local + '.site.local') : (await readBlob()).state
}

export async function saveSite(site, revision) {
  if (!validSite(site)) throw new Error('Invalid public site')
  const next = { revision: randomUUID(), site }
  const data = JSON.stringify(next)
  const local = localFile()
  if (local) {
    const file = local + '.site.local'
    if (readLocal(file).revision !== revision) return null
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const tmp = file + '.' + next.revision + '.tmp'
    try {
      writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 })
      renameSync(tmp, file)
    } finally {
      rmSync(tmp, { force: true })
    }
    return next
  }
  const { state, etag } = await readBlob(true)
  if (state.revision !== revision) return null
  try {
    await put(pathname, data, {
      access: 'private',
      addRandomSuffix: false,
      contentType: 'application/json',
      ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
    })
    return next
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError) return null
    if (!etag && (await readBlob()).state.revision !== 'new') return null
    throw e
  }
}
