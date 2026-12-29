import { randomUUID } from 'node:crypto'
import { sessionVersion } from './auth.mjs'
import { studentSession } from './student.mjs'
import { localFile, publicRevision, readData, saveData } from './storage.mjs'
import { emptyLibrary, validLibrary, validMedia, validPosition } from './course-model.mjs'
import { removeMedia, verifyMedia } from './media.mjs'

const canTeach = (state, version) => version === (state.auth?.version || 'initial')
const grantOwner = (state, id) => state.portal?.grants.find((g) => g.id === id)?.studentId
const assigned = (courses, studentId) =>
  courses.filter((c) => c.published && c.studentIds.includes(studentId))

export function studentCatalogKey(portal, studentId) {
  return assigned(portal?.library?.courses ?? [], studentId)
    .map((c) => c.version)
    .join('.')
}

export function canWatch(state, role, grantId, media) {
  const library = state.portal?.library
  if (!library || !validMedia(media)) return false
  if (role === 'admin')
    return (
      library.pending.some((p) => p.media === media) ||
      library.courses.some((c) => c.lessons.some((l) => l.media === media))
    )
  const studentId = role === 'student' && grantOwner(state, grantId)
  return (
    !!studentId &&
    assigned(library.courses, studentId).some((c) => c.lessons.some((l) => l.media === media))
  )
}

function write(state, library) {
  // The teacher's offline copy and open forms track records, not playhead updates.
  return saveData(
    state.data,
    state.revision,
    state.auth,
    {
      grants: state.portal?.grants ?? [],
      revision: publicRevision(state),
      library,
    },
    state.vault,
  )
}

export async function reserveMedia(req, media) {
  const version = sessionVersion(req)
  if (!version || !validMedia(media)) return false
  for (let attempt = 0; attempt < 3; attempt++) {
    const state = await readData()
    if (!canTeach(state, version)) return false
    const library = state.portal?.library ?? emptyLibrary()
    if (canWatch(state, 'admin', null, media) || library.trash.includes(media)) return false
    library.pending.push({ media, createdAt: Date.now() })
    if (await write(state, library)) return true
  }
  return false
}

function adminCatalog(state, library) {
  return {
    courses: library.courses,
    progress: library.progress,
    enabledIds: (state.portal?.grants ?? []).map((g) => g.studentId),
    localUpload: Boolean(localFile()),
  }
}

function studentCatalog(library, studentId) {
  const watched = new Map(
    library.progress.filter((p) => p.studentId === studentId).map((p) => [p.lessonId, p]),
  )
  return assigned(library.courses, studentId).map(({ id, title, description, lessons }) => ({
    id,
    title,
    description,
    lessons: lessons.map(({ id, title, description, media, duration }) => {
      const p = watched.get(id)
      return {
        id,
        title,
        description,
        media,
        duration,
        position: p?.position ?? 0,
        completed: p?.completed ?? false,
        updatedAt: p?.updatedAt ?? 0,
      }
    }),
  }))
}

// Move abandoned uploads out of reach before deleting bytes. Failed deletes
// remain in the queue for the next teacher visit, never for a student request.
function expireUploads(library) {
  const cutoff = Date.now() - 24 * 3600000
  library.pending = library.pending.filter((p) => {
    if (p.createdAt >= cutoff) return true
    library.trash.push(p.media)
    return false
  })
}

async function cleanTrash(state) {
  const library = state.portal.library
  if (!library.trash.length) return
  const queue = library.trash.slice(0, 100)
  const removed = new Set()
  for (let i = 0; i < queue.length; i += 6) {
    await Promise.allSettled(
      queue.slice(i, i + 6).map(async (media) => {
        await removeMedia(media)
        removed.add(media)
      }),
    )
  }
  if (removed.size) {
    library.trash = library.trash.filter((media) => !removed.has(media))
    // A concurrent save may have retained the queue. Deleting a missing file is harmless.
    await write(state, library)
  }
}

function recordProgress(library, studentId, body) {
  const { lessonId, media, completed, position } = body
  const lesson = assigned(library.courses, studentId)
    .flatMap((c) => c.lessons)
    .find((l) => l.id === lessonId && l.media === media)
  if (!lesson) return 404
  if (!validPosition(position) || typeof completed !== 'boolean') return 400
  const old = library.progress.find((p) => p.studentId === studentId && p.lessonId === lessonId)
  const seconds = lesson.duration ? Math.min(position, lesson.duration) : position
  if (old && old.position === seconds && old.completed === completed) return 200
  const next = { studentId, lessonId, position: seconds, completed, updatedAt: Date.now() }
  if (old) Object.assign(old, next)
  else library.progress.push(next)
  return 0
}

async function editLibrary(state, library, body) {
  const { operation, course, media } = body
  if (operation === 'discard') {
    if (!validMedia(media)) return 'invalid_data'
    if (library.pending.some((p) => p.media === media)) {
      library.pending = library.pending.filter((p) => p.media !== media)
      library.trash.push(media)
    }
    return
  }
  if (!['delete', 'save'].includes(operation) || !course || typeof course.id !== 'string')
    return 'invalid_data'
  const old = library.courses.find((c) => c.id === course.id)
  if ((old?.version ?? '') !== course.version || (!old && operation === 'delete')) return 'conflict'
  const before = old?.lessons ?? []
  const after = operation === 'save' ? { ...course, version: randomUUID() } : null
  if (after && !Array.isArray(after.lessons)) return 'invalid_data'
  const lessons = after?.lessons ?? []
  const unchanged = new Set(
    lessons
      .filter((l) => l && before.some((b) => b.media === l.media && b.id === l.id))
      .map((l) => l.id),
  )
  const reset = new Set(before.filter((l) => !unchanged.has(l.id)).map((l) => l.id))
  library.progress = library.progress.filter((p) => !reset.has(p.lessonId))
  library.courses = library.courses.filter((c) => c.id !== course.id)
  if (after) library.courses.unshift(after)
  for (const l of before)
    if (!lessons.some((next) => next?.media === l.media)) library.trash.push(l.media)
  const pending = new Set(library.pending.map((p) => p.media))
  const additions = lessons.filter((l) => !before.some((b) => b.media === l?.media))
  if (additions.some((l) => !pending.has(l?.media))) return 'missing_video'
  const used = new Set(additions.map((l) => l.media))
  library.pending = library.pending.filter((p) => !used.has(p.media))
  if (!validLibrary(library, state.data)) return 'invalid_data'
  // Bound the admin response and avoid excessive simultaneous metadata lookups.
  if (Buffer.byteLength(JSON.stringify(library.courses)) > 2500000) return 'too_large'
  for (let i = 0; i < additions.length; i += 6) {
    const ready = await Promise.all(additions.slice(i, i + 6).map((l) => verifyMedia(l.media)))
    if (!ready.every(Boolean)) return 'missing_video'
  }
}

export async function courseRequest(req, body, send) {
  const student = body.action === 'studentCourses'
  const token = student ? studentSession(req) : sessionVersion(req)
  if (!token) return send(401, 'unauthorized')
  for (let attempt = 0; attempt < 3; attempt++) {
    const state = await readData()
    const library = state.portal?.library ?? emptyLibrary()
    if (student) {
      const studentId = grantOwner(state, token)
      if (!studentId || studentId !== body.studentId) return send(401, 'unauthorized')
      if (body.operation === 'list') return send(200, studentCatalog(library, studentId))
      if (body.operation !== 'progress') return send(400, 'invalid_data')
      const status = recordProgress(library, studentId, body)
      if (status === 404) return send(404, 'not_found')
      if (status === 400) return send(400, 'invalid_data')
      if (status === 200 || (await write(state, library))) return send(200, { ok: true })
      continue
    }
    if (!canTeach(state, token)) return send(401, 'unauthorized')
    const count = library.pending.length
    expireUploads(library)
    if (body.operation === 'list' && count === library.pending.length) {
      if (library.trash.length) await cleanTrash(state).catch(() => {})
      return send(200, adminCatalog(state, library))
    }
    if (body.operation !== 'list') {
      const error = await editLibrary(state, library, body)
      if (error) return send(error === 'conflict' ? 409 : error === 'too_large' ? 413 : 400, error)
    }
    const saved = await write(state, library)
    if (!saved) continue
    await cleanTrash(saved).catch(() => {})
    return send(200, body.operation === 'discard' ? { ok: true } : adminCatalog(saved, library))
  }
  return send(409, 'conflict')
}
