import { validData } from '../server/validate.mjs'
import { backupKey, type BackupKey } from './backup.ts'
import type { Data } from './model.ts'

// Only pending, mergeable edits keep their original server data. This never
// leaves the encrypted payload and is dropped after acknowledgement.
export type OfflineSnapshot = { data: Data; revision: string; twoFactor: boolean; syncBase?: Data }
export type LocalCopy = {
  id: string
  pending: boolean
  savedAt: number
  salt: Uint8Array<ArrayBuffer>
  iv: Uint8Array<ArrayBuffer>
  ciphertext: ArrayBuffer
}

export class OfflineConflict extends Error {
  constructor() {
    super('نسخهٔ آفلاین در پنجرهٔ دیگری تغییر کرده است. دوباره آن را باز کنید.')
    this.name = 'OfflineConflict'
  }
}

const encode = new TextEncoder()
const maxBytes = 4_000_000
const storeName = 'copies'
const recordKey = 'current'

// Different authenticated context from exported .p10 backups. No student, session or
// revision information in the clear. The lock screen can show the date and sync hint.
function context({ id, pending, savedAt, salt }: Omit<LocalCopy, 'ciphertext'>) {
  return encode.encode(JSON.stringify(['P10-OFFLINE-1', id, pending, savedAt, ...salt]))
}

function assertCopy(copy: LocalCopy) {
  if (
    !copy ||
    typeof copy.id !== 'string' ||
    !/^[0-9a-f-]{36}$/.test(copy.id) ||
    typeof copy.pending !== 'boolean' ||
    !Number.isSafeInteger(copy.savedAt) ||
    copy.savedAt <= 0 ||
    !(copy.salt instanceof Uint8Array && copy.salt.length === 16) ||
    !(copy.iv instanceof Uint8Array && copy.iv.length === 12) ||
    !(copy.ciphertext instanceof ArrayBuffer) ||
    copy.ciphertext.byteLength < 16 ||
    copy.ciphertext.byteLength > (copy.pending ? 2 * maxBytes : maxBytes) + 16
  )
    throw new Error('نسخهٔ آفلاین این دستگاه معتبر نیست.')
}

function assertSnapshot(snapshot: OfflineSnapshot) {
  if (
    !snapshot ||
    typeof snapshot.revision !== 'string' ||
    !/^[\w".:/+=-]{1,256}$/.test(snapshot.revision) ||
    typeof snapshot.twoFactor !== 'boolean' ||
    !validData(snapshot.data) ||
    (snapshot.syncBase !== undefined && !validData(snapshot.syncBase))
  )
    throw new Error('اطلاعات برای ذخیرهٔ آفلاین معتبر نیست.')
}

export async function unlockCopy(copy: LocalCopy, password: string) {
  assertCopy(copy)
  if (password.length < 12) throw new Error('رمز آفلاین باید حداقل ۱۲ کاراکتر باشد.')
  const key = await backupKey(password, copy.salt)
  try {
    const bytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: copy.iv, additionalData: context(copy) },
      key.key,
      copy.ciphertext,
    )
    const snapshot: OfflineSnapshot = JSON.parse(new TextDecoder().decode(bytes))
    assertSnapshot(snapshot)
    return { snapshot, key }
  } catch {
    throw new Error('رمز آفلاین درست نیست یا اطلاعات این دستگاه آسیب دیده است.')
  }
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('p10-academy-offline', 1)
    let blocked = false
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      blocked = true
      reject(new Error('پنجره‌های دیگر برنامه را ببندید و دوباره امتحان کنید.'))
    }
    request.onsuccess = () => {
      if (blocked) request.result.close()
      else resolve(request.result)
    }
  })
}

// Encryption finishes before this transaction starts. Compare and replace in a
// single readwrite transaction so even two installed app windows cannot race.
async function transact(change?: { expectedId: string | undefined; next?: LocalCopy }) {
  const db = await openDatabase()
  try {
    return await new Promise<LocalCopy | undefined>((resolve, reject) => {
      const tx = db.transaction(storeName, change ? 'readwrite' : 'readonly')
      const store = tx.objectStore(storeName)
      const request = store.get(recordKey)
      let existing: LocalCopy | undefined
      let failure: unknown
      tx.oncomplete = () => resolve(existing)
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('ذخیره‌سازی دستگاه انجام نشد.'))
      request.onsuccess = () => {
        try {
          existing = request.result
          if (existing !== undefined) assertCopy(existing)
          if (!change) return
          if (existing?.id !== change.expectedId) throw new OfflineConflict()
          if (change.next) store.put(change.next, recordKey)
          else store.delete(recordKey)
        } catch (error) {
          failure = error
          tx.abort()
        }
      }
    })
  } finally {
    db.close()
  }
}

export function readCopy() {
  return transact()
}

export async function writeCopy(
  snapshot: OfflineSnapshot,
  key: BackupKey,
  pending: boolean,
  expectedId: string | undefined,
): Promise<LocalCopy> {
  assertSnapshot(snapshot)
  const { data, revision, twoFactor } = snapshot
  const current = encode.encode(JSON.stringify({ data, revision, twoFactor }))
  const bytes =
    pending && snapshot.syncBase
      ? encode.encode(JSON.stringify({ data, revision, twoFactor, syncBase: snapshot.syncBase }))
      : current
  if (current.length > maxBytes || bytes.length > 2 * maxBytes)
    throw new Error('حجم اطلاعات از ظرفیت همگام‌سازی بیشتر است.')
  const metadata = {
    id: crypto.randomUUID(),
    savedAt: Date.now(),
    pending,
    salt: key.salt.slice(),
    iv: crypto.getRandomValues(new Uint8Array(12)),
  }
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: metadata.iv, additionalData: context(metadata) },
    key.key,
    bytes,
  )
  const next = { ...metadata, ciphertext }
  assertCopy(next)
  await transact({ expectedId, next })
  return next
}

export async function deleteCopy(expectedId: string) {
  if (!expectedId) throw new OfflineConflict()
  await transact({ expectedId })
}
