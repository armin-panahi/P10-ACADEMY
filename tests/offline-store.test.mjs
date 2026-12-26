import test from 'node:test'
import assert from 'node:assert/strict'
import { backupKey } from '../src/backup.ts'
import {
  deleteCopy,
  OfflineConflict,
  readCopy,
  unlockCopy,
  writeCopy,
} from '../src/offline-store.ts'

const password = 'p10-test-offline-only'
const snapshot = {
  revision: 'sample-revision',
  twoFactor: true,
  data: {
    students: [
      {
        id: 'test',
        name: 'نام ساختگی',
        age: null,
        grade: '',
        phone: '',
        subject: 'Example',
        fee: 100,
        slots: [],
        start: '2026-01-01',
        archived: false,
      },
    ],
    lessons: [],
    payments: [],
  },
}

// Node lacks IndexedDB. Model just its request/transaction callbacks, with
// structured cloning so test mutations cannot affect a previously saved record.
function device(t) {
  const original = globalThis.indexedDB
  t.after(() => {
    if (original) globalThis.indexedDB = original
    else delete globalThis.indexedDB
  })
  const records = new Map()
  const db = {
    close() {},
    transaction(_store, mode) {
      const request = {}
      let aborted = false
      const tx = {
        abort() {
          aborted = true
        },
        objectStore: () => ({
          get(key) {
            queueMicrotask(() => {
              request.result = structuredClone(records.get(key))
              request.onsuccess()
              if (aborted) tx.onabort()
              else tx.oncomplete()
            })
            return request
          },
          put(value, key) {
            assert.equal(mode, 'readwrite')
            records.set(key, structuredClone(value))
          },
          delete(key) {
            assert.equal(mode, 'readwrite')
            records.delete(key)
          },
        }),
      }
      return tx
    },
  }
  globalThis.indexedDB = {
    open() {
      const request = { result: db }
      queueMicrotask(() => request.onsuccess())
      return request
    },
  }
}

test('only encrypted data persists, unlock verifies the password and authenticated metadata', async (t) => {
  device(t)
  const key = await backupKey(password)
  await writeCopy(snapshot, key, true, undefined)
  const copy = await readCopy()
  assert.deepEqual(Object.keys(copy).sort(), ['ciphertext', 'id', 'iv', 'pending', 'salt', 'savedAt'])
  assert.equal(new TextDecoder().decode(copy.ciphertext).includes(snapshot.data.students[0].name), false)
  const unlocked = await unlockCopy(copy, password)
  assert.deepEqual(unlocked.snapshot, snapshot)
  assert.equal(unlocked.key.key.extractable, false)
  await assert.rejects(unlockCopy(copy, password + 'x'))
  const bytes = new Uint8Array(copy.ciphertext.slice(0))
  bytes[0] ^= 1
  for (const patch of [
    { pending: false },
    { savedAt: copy.savedAt + 1 },
    { id: crypto.randomUUID() },
    { ciphertext: bytes.buffer },
  ])
    await assert.rejects(unlockCopy({ ...copy, ...patch }, password))
  const next = await writeCopy(snapshot, unlocked.key, false, copy.id)
  assert.notDeepEqual(next.iv, copy.iv)
  assert.notEqual(next.id, copy.id)
  assert.deepEqual((await unlockCopy(await readCopy(), password)).snapshot, snapshot)
})

test('another window cannot replace, delete or resurrect a newer offline copy', async (t) => {
  device(t)
  const key = await backupKey(password)
  assert.equal(await readCopy(), undefined)
  const first = await writeCopy(snapshot, key, false, undefined)
  const latest = await writeCopy(snapshot, key, true, first.id)
  await assert.rejects(writeCopy(snapshot, key, false, first.id), OfflineConflict)
  await assert.rejects(writeCopy(snapshot, key, false, undefined), OfflineConflict)
  await assert.rejects(deleteCopy(first.id), OfflineConflict)
  assert.deepEqual(await readCopy(), latest)
  await deleteCopy(latest.id)
  await assert.rejects(writeCopy(snapshot, key, false, latest.id), OfflineConflict)
  assert.equal(await readCopy(), undefined)
})

test('invalid edits fail before replacing the previous offline snapshot', async (t) => {
  device(t)
  const key = await backupKey(password)
  const first = await writeCopy(snapshot, key, true, undefined)
  for (const patch of [
    { data: { ...snapshot.data, payments: [{ amount: -1 }] } },
    { revision: '' },
    { twoFactor: 'yes' },
  ])
    await assert.rejects(writeCopy({ ...snapshot, ...patch }, key, true, first.id))
  assert.deepEqual(await readCopy(), first)
})
