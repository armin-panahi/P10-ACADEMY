import test from 'node:test'
import assert from 'node:assert/strict'
import { backupKey, encryptBackup, readBackup } from '../src/backup.ts'
import { validData } from '../server/validate.mjs'
const password = 'example-test-backup'
const s = {
  id: 's',
  name: 'نام فرضی',
  age: 10,
  subject: 'JS',
  grade: '',
  phone: '',
  fee: 10,
  slots: [],
  archived: false,
  start: '2026-01-01',
  guardian: 'ولی',
  guardianPhone: '',
  online: true,
  meeting: 'https://example.org/class',
  learning: {
    level: 'beginner',
    notes: 'teacher',
    strengths: '',
    projects: '',
    focus: '',
    topics: [{ id: 'one', title: 'JS', state: 'todo' }],
  },
}
const data = { students: [s], lessons: [], payments: [] }
test('education and meeting metadata validate; unsafe links and invalid progress fail', () => {
  assert.ok(validData(data))
  for (const patch of [
    { meeting: 'javascript:alert(1)' },
    { learning: { ...s.learning, topics: [{ id: 'one', title: 'JS', state: 'other' }] } },
  ])
    assert.equal(validData({ ...data, students: [{ ...s, ...patch }] }), false)
})
test('encrypted backup roundtrip, wrong password and modified bytes', async () => {
  const key = await backupKey(password)
  const file = await encryptBackup(data, key)
  assert.deepEqual((await readBackup(file, password)).data, data)
  assert.equal((await file.text()).includes(s.name), false)
  await assert.rejects(readBackup(file, password + 'x'))
  const bytes = new Uint8Array(await file.arrayBuffer())
  bytes[bytes.length - 1] ^= 1
  await assert.rejects(readBackup(new Blob([bytes]), password))
})
