import assert from 'node:assert/strict'
import test from 'node:test'
import { reconciliation } from '../src/reconcile.ts'

const local = {
  data: { students: [], payments: [{ id: 'one' }], lessons: [] },
  revision: 'r1',
  twoFactor: false,
}
test('pending changes can only replace the revision that was edited', () => {
  const other = { ...local, revision: 'r2', data: { ...local.data, payments: [] } }
  assert.equal(reconciliation(local, other, true), 'conflict')
  assert.equal(reconciliation(local, other, false), 'download')
  assert.equal(reconciliation(local, { ...other, revision: 'r1' }, true), 'upload')
})
test('reconnect after lost acknowledgement adopts matching server data without replay', () => {
  const saved = { ...structuredClone(local), revision: 'r2' }
  assert.equal(reconciliation(local, saved, true), 'current')
  assert.equal(reconciliation(local, saved, false), 'current')
})
