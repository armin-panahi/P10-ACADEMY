import type { OfflineSnapshot } from './offline-store.ts'
import { sameRevision } from '../server/validate.mjs'

// Use the same revision the user edited. A lost response after a successful save
// must not generate a second payment or a spurious overwrite on reconnect.
export function reconciliation(local: OfflineSnapshot, remote: OfflineSnapshot, pending: boolean) {
  if (sameRevision(local.revision, remote.revision)) return pending ? 'upload' : 'current'
  if (JSON.stringify(local.data) === JSON.stringify(remote.data)) return 'current'
  return pending ? 'conflict' : 'download'
}
