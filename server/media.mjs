import { BlobNotFoundError, del, get, head } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { link, lstat, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { validMedia } from './course-model.mjs'
import { localFile } from './storage.mjs'

export const maxVideoSize = 1024 ** 3
const rangeLimit = 4 * 1024 ** 2

export function mediaType(media) {
  return media.endsWith('.mp4') ? 'video/mp4' : 'video/webm'
}

function location(media) {
  if (!validMedia(media)) throw new TypeError('Invalid media identifier')
  const file = localFile()
  return file
    ? { folder: file + '.videos', path: join(file + '.videos', media) }
    : { path: 'courses/' + media }
}

async function mediaSize(media) {
  const { folder, path } = location(media)
  try {
    let size
    if (folder) {
      const file = await lstat(path)
      if (!file.isFile()) return 0
      size = file.size
    } else {
      const blob = await head(path)
      if (blob.pathname !== path || blob.contentType !== mediaType(media)) return 0
      size = blob.size
    }
    return Number.isSafeInteger(size) && size > 0 && size <= maxVideoSize ? size : 0
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof BlobNotFoundError) return 0
    throw error
  }
}

export async function verifyMedia(media) {
  return validMedia(media) && (await mediaSize(media)) > 0
}

export async function removeMedia(media) {
  const { folder, path } = location(media)
  if (folder) await rm(path, { force: true })
  else await del(path)
}

// Only publish a complete file. Linking the temporary file atomically fails if
// a video already exists at that path, even if another upload just finished.
export async function writeLocalVideo(req, media, size) {
  const { folder, path } = location(media)
  if (!folder) throw new Error('Local video storage disabled')
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const temporary = join(folder, randomUUID() + '.part')
  const stream = createWriteStream(temporary, { flags: 'wx', mode: 0o600 })
  try {
    await pipeline(req, stream)
    if (stream.bytesWritten !== size) throw new Error('Incomplete video upload')
    await link(temporary, path)
  } finally {
    await rm(temporary, { force: true })
  }
}

// Browsers use single byte ranges for native seeking. Bound open-ended reads
// so later requests recheck the grant and remain small enough for a function.
function byteRange(header, size) {
  if (header === undefined) return { start: 0, end: size - 1 }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header)
  if (!match || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  if (start > end || start >= size) return null
  return { start, end: Math.min(end, start + rangeLimit - 1) }
}

export async function serveVideo(req, res, media) {
  const { folder, path } = location(media)
  const size = await mediaSize(media)
  if (!size) {
    res.statusCode = 404
    return res.end()
  }
  res.setHeader('Accept-Ranges', 'bytes')
  const requested = req.method === 'GET' ? req.headers.range : undefined
  const range = byteRange(requested, size)
  if (!range) {
    res.statusCode = 416
    res.setHeader('Content-Range', 'bytes */' + size)
    return res.end()
  }
  const { start, end } = range
  const contentRange = 'bytes ' + start + '-' + end + '/' + size
  let source
  if (req.method === 'GET') {
    if (folder) source = createReadStream(path, range)
    else {
      const headers = { 'Accept-Encoding': 'identity' }
      if (requested) headers.Range = 'bytes=' + start + '-' + end
      const result = await get(path, { access: 'private', headers })
      if (!result?.stream) {
        res.statusCode = 404
        return res.end()
      }
      // The SDK exposes 206 as statusCode 200, but retains Content-Range.
      if (requested && result.headers.get('content-range') !== contentRange) {
        await result.stream.cancel()
        throw new Error('Unexpected video range')
      }
      source = Readable.fromWeb(result.stream)
    }
  }
  res.statusCode = requested ? 206 : 200
  res.setHeader('Content-Type', mediaType(media))
  res.setHeader('Content-Length', end - start + 1)
  if (requested) res.setHeader('Content-Range', contentRange)
  if (!source) return res.end()
  await pipeline(source, res)
}
