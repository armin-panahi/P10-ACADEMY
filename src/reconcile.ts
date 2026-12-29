import type { OfflineSnapshot } from './offline-store.ts'
import { sameRevision } from '../server/validate.mjs'
import { mergeOffline } from './merge-save.ts'

// Use the same revision the user edited. A lost response after a successful save
// must not generate a second payment or a spurious overwrite on reconnect.
export function reconciliation(local: OfflineSnapshot, remote: OfflineSnapshot, pending: boolean) {
  if (sameRevision(local.revision, remote.revision)) return pending ? 'upload' : 'current'
  if (JSON.stringify(local.data) === JSON.stringify(remote.data)) return 'current'
  return pending ? 'conflict' : 'download'
}

// Old-format copies and strict changes (deletions, restores, undo) carry
// no baseline and retain the explicit conflict review flow.
export function pendingResolution(local: OfflineSnapshot, remote: OfflineSnapshot) {
  if (JSON.stringify(local.data) === JSON.stringify(remote.data)) return 'applied'
  if (sameRevision(local.revision, remote.revision)) return local.data
  return local.syncBase ? mergeOffline(local.syncBase, local.data, remote.data) : 'conflict'
}
