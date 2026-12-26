import type { Data } from './model.ts'

const magic = new TextEncoder().encode('P10-BACKUP-1\n')
const encode = new TextEncoder()
const saltLength = 16,
  ivLength = 12

export async function backupKey(
  password: string,
  salt = crypto.getRandomValues(new Uint8Array(saltLength)),
) {
  if (password.length < 12) throw new Error('رمز نسخه پشتیبان باید حداقل ۱۲ کاراکتر باشد.')
  const base = await crypto.subtle.importKey('raw', encode.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ])
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  return { key, salt }
}
export type BackupKey = Awaited<ReturnType<typeof backupKey>>
export async function encryptBackup(data: Data, { key, salt }: BackupKey) {
  const iv = crypto.getRandomValues(new Uint8Array(ivLength))
  const payload = encode.encode(JSON.stringify({ created: new Date().toISOString(), data }))
  const content = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: magic },
    key,
    payload,
  )
  return new Blob([magic, salt, iv, content], { type: 'application/octet-stream' })
}
export async function readBackup(
  file: Blob,
  password: string,
): Promise<{ created: string; data: Data }> {
  if (file.size > 4_100_000) throw new Error('حجم فایل بیشتر از ظرفیت پنل است.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes.length < magic.length + saltLength + ivLength + 16 || !magic.every((b, i) => bytes[i] === b))
    throw new Error('فایل پشتیبان معتبر نیست.')
  const start = magic.length + saltLength
  const { key } = await backupKey(password, bytes.slice(magic.length, start))
  const iv = bytes.slice(start, start + ivLength)
  try {
    const payload = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: magic },
      key,
      bytes.slice(start + ivLength),
    )
    const result = JSON.parse(new TextDecoder().decode(payload))
    if (
      !Number.isFinite(Date.parse(result.created)) ||
      !['students', 'payments', 'lessons'].every((k) => Array.isArray(result.data[k]))
    )
      throw new Error()
    return result
  } catch {
    throw new Error('رمز فایل درست نیست یا فایل ناقص است.')
  }
}
