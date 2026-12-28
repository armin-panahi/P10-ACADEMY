import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { getPayloadFromClientToken } from '@vercel/blob/client'
import video from '../api/video.js'
import { sessionCookie } from '../server/auth.mjs'
import { removeMedia, verifyMedia } from '../server/media.mjs'

// Exercise the real Blob SDK while routing every storage request to memory.
async function fixture(t) {
  process.env.VERCEL = '1'
  process.env.ADMIN_SECRET = randomBytes(32).toString('hex')
  process.env.ADMIN_PASSWORD = randomBytes(16).toString('hex')
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_mockstore_for_test'
  delete process.env.BLOB_STORE_ID
  const server = createServer(video)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const host = '127.0.0.1:' + server.address().port
  const cookie = sessionCookie().split(';')[0]
  const media = randomUUID() + '.webm'
  const pathname = 'courses/' + media
  const bytes = Buffer.from('mock private video for range tests')
  const metadata = { pathname, size: bytes.length, contentType: 'video/webm' }
  const deleted = []
  let stored = { students: [], payments: [], lessons: [] }
  let etag = '"first"'
  const localFetch = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const target = new URL(url)
    if (init.method === 'PUT') {
      assert.equal(new Headers(init.headers).get('x-if-match'), etag)
      stored = await new Response(init.body).json()
      etag = '"next"'
      return Response.json({ etag, pathname: 'academy/v1.json' })
    }
    if (target.pathname === '/academy/v1.json') return Response.json(stored, { headers: { etag } })
    if (target.searchParams.get('url') === pathname) return Response.json(metadata)
    if (target.pathname.endsWith('/delete')) {
      deleted.push(...JSON.parse(init.body).urls)
      return Response.json({})
    }
    assert.equal(target.hostname, 'mockstore.private.blob.vercel-storage.com')
    assert.equal(target.pathname, '/' + pathname)
    const headers = new Headers(init.headers)
    assert.equal(headers.get('accept-encoding'), 'identity')
    assert.equal(headers.get('range'), 'bytes=5-11')
    return new Response(bytes.subarray(5, 12), {
      status: 206,
      headers: { 'content-range': 'bytes 5-11/' + bytes.length, 'content-length': '7' },
    })
  })
  const url = 'http://' + host + '/api/video?role=admin&media=' + media
  const token = (path = pathname, headers = {}) =>
    localFetch(url, {
      method: 'POST',
      headers: { origin: 'https://' + host, cookie, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        type: 'blob.generate-client-token',
        payload: { pathname: path, multipart: true },
      }),
    })
  const read = (method, headers) => localFetch(url, { method, headers: { cookie, ...headers } })
  return { token, read, media, pathname, bytes, metadata, deleted }
}

test('direct upload token is restricted to one new private course video', async (t) => {
  const { token, pathname } = await fixture(t)
  assert.equal((await token(pathname, { cookie: '' })).status, 401)
  assert.equal((await token(pathname, { origin: 'https://other.invalid' })).status, 403)
  for (const path of [
    'academy/v1.json',
    'courses/../academy/v1.json',
    'courses/bad.webm',
    pathname + '.js',
  ])
    assert.equal((await token(path)).status, 400)
  const response = await token()
  assert.equal(response.status, 200)
  assert.match(response.headers.get('cache-control'), /no-store/)
  const { clientToken } = await response.json()
  const payload = getPayloadFromClientToken(clientToken)
  assert.equal(payload.pathname, pathname)
  assert.deepEqual(payload.allowedContentTypes, ['video/webm'])
  assert.equal(payload.maximumSizeInBytes, 1024 ** 3)
  assert.equal(payload.allowOverwrite, false)
  assert.equal(payload.addRandomSuffix, false)
  assert.ok(payload.validUntil > Date.now() && payload.validUntil <= Date.now() + 3600000)
  assert.equal((await token()).status, 409)
})

test('private Blob playback relays the requested bytes through the signed-in endpoint', async (t) => {
  const { token, read, bytes } = await fixture(t)
  assert.equal((await read('GET')).status, 404)
  assert.equal((await token()).status, 200)
  assert.equal((await read('GET', { cookie: '' })).status, 401)
  const head = await read('HEAD')
  assert.equal(head.status, 200)
  assert.equal(head.headers.get('content-length'), String(bytes.length))
  const response = await read('GET', { range: 'bytes=5-11' })
  assert.equal(response.status, 206)
  assert.equal(response.headers.get('content-range'), 'bytes 5-11/' + bytes.length)
  assert.equal(response.headers.get('content-length'), '7')
  assert.equal(response.headers.get('content-type'), 'video/webm')
  assert.match(response.headers.get('cache-control'), /no-store/)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes.subarray(5, 12))
})

test('metadata must match the pending video and deletes stay inside courses/', async (t) => {
  const { media, pathname, metadata, deleted } = await fixture(t)
  assert.equal(await verifyMedia(media), true)
  for (const patch of [
    { size: 0 },
    { size: 1024 ** 3 + 1 },
    { contentType: 'text/html' },
    { pathname: 'other' },
  ]) {
    const previous = { ...metadata }
    Object.assign(metadata, patch)
    assert.equal(await verifyMedia(media), false)
    Object.assign(metadata, previous)
  }
  await assert.rejects(removeMedia('../academy/v1.json'))
  await removeMedia(media)
  assert.deepEqual(deleted, [pathname])
})
