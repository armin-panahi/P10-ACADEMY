import { get, head, put, BlobPreconditionFailedError } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { validData } from './validate.mjs'
import { validAuth } from './auth.mjs'
import { validPortal } from './student.mjs'

const pathname = 'academy/v1.json'
const initial = () => ({ data: { students: [], lessons: [], payments: [] }, revision: 'new' })

export const publicRevision = (state) => state.portal?.revision ?? state.auth?.viewRevision ?? state.revision

export function localFile() {
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') return null
  return process.env.P10_DATA_FILE || join(homedir(), '.p10-academy', 'data.json')
}

function readLocal(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return initial()
    throw error
  }
}

// Synchronous compare + rename keeps writes atomic within a local dev server.
function writeLocal(file, content, revision) {
  if (readLocal(file).revision !== revision) return null
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const next = { ...content, revision: randomUUID() }
  const temporary = file + '.' + next.revision + '.tmp'
  try {
    writeFileSync(temporary, JSON.stringify(next), { flag: 'wx', mode: 0o600 })
    renameSync(temporary, file)
  } finally {
    rmSync(temporary, { force: true })
  }
  return next
}

async function readBlob() {
  // Compression turns the Blob's strong ETag into W/"…", which cannot be
  // used for If-Match. Read the original representation even for large files.
  const result = await get(pathname, {
    access: 'private',
    useCache: false,
    headers: { 'Accept-Encoding': 'identity' },
  })
  if (!result) return initial()
  const stored = await new Response(result.stream).json()
  let revision = result.blob.etag
  if (revision.startsWith('W/')) {
    // If an intermediary compressed the response anyway, only use a strong
    // validator confirmed by Blob for this exact object, never a newer one.
    const metadata = await head(pathname)
    if (!metadata.etag?.startsWith('"') || revision !== 'W/' + metadata.etag)
      throw new Error('Blob revision changed during read')
    revision = metadata.etag
  }
  // Older stores contain raw records or the format 2 administrator envelope.
  if (stored?.format === 3) {
    if (!stored.portal) throw new Error('Missing access settings')
    return { data: stored.data, auth: stored.auth, portal: stored.portal, revision }
  }
  const content = stored?.format === 2 ? { data: stored.data, auth: stored.auth } : { data: stored }
  if (stored?.format === 2 && !validAuth(stored.auth)) throw new Error('Invalid credentials in storage')
  return { ...content, revision }
}

export async function readData() {
  const file = localFile()
  const state = file ? readLocal(file) : await readBlob()
  if (!state.revision || !validData(state.data)) throw new Error('Invalid data in storage')
  if (state.auth !== undefined && !validAuth(state.auth))
    throw new Error('Invalid credentials in storage')
  if (state.portal !== undefined && !validPortal(state.portal, state.data))
    throw new Error('Invalid access settings in storage')
  return state
}

export async function saveData(data, revision, auth, portal) {
  const content = { data, ...(auth && { auth }), ...(portal && { portal }) }
  const file = localFile()
  if (file) return writeLocal(file, content, revision)
  try {
    const stored = portal ? { format: 3, ...content } : auth ? { format: 2, ...content } : data
    const result = await put(pathname, JSON.stringify(stored), {
      access: 'private',
      addRandomSuffix: false,
      contentType: 'application/json',
      ...(revision === 'new' ? { allowOverwrite: false } : { ifMatch: revision }),
    })
    return { ...content, revision: result.etag }
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError) return null
    // Two tabs may attempt to create the very first snapshot.
    if (revision === 'new' && (await readBlob()).revision !== 'new') return null
    throw error
  }
}
