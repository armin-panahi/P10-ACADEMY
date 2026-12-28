import { randomUUID } from 'node:crypto'

const uuid = (id) =>
  typeof id === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/.test(id)
export function validMedia(media) {
  return (
    typeof media === 'string' && uuid(media.slice(0, 36)) && ['.mp4', '.webm'].includes(media.slice(36))
  )
}
const title = (v) => typeof v === 'string' && v.length <= 120 && !!v.trim()
const text = (v) => typeof v === 'string' && v.length <= 2000
const fields = (row, keys) =>
  row && Object.keys(row).length === keys.length && keys.every((k) => Object.hasOwn(row, k))
export const validPosition = (v) => Number.isSafeInteger(v) && v >= 0 && v <= 604800
export const emptyLibrary = () => ({ courses: [], progress: [], pending: [], trash: [] })

function validCourse(c, active) {
  return (
    fields(c, ['id', 'version', 'title', 'description', 'published', 'lessons', 'studentIds']) &&
    uuid(c.id) &&
    uuid(c.version) &&
    title(c.title) &&
    text(c.description) &&
    typeof c.published === 'boolean' &&
    Array.isArray(c.studentIds) &&
    new Set(c.studentIds).size === c.studentIds.length &&
    c.studentIds.every((id) => active.has(id)) &&
    Array.isArray(c.lessons) &&
    c.lessons.length <= 100 &&
    (!c.published || c.lessons.length > 0) &&
    c.lessons.every(
      (l) =>
        fields(l, ['id', 'title', 'description', 'duration', 'media']) &&
        uuid(l.id) &&
        title(l.title) &&
        text(l.description) &&
        validMedia(l.media) &&
        validPosition(l.duration),
    )
  )
}

// Progress is keyed by lesson across the library. One video belongs to exactly
// one lesson, one uncommitted upload or the deletion queue.
export function validLibrary(library, data) {
  const { courses, progress, pending, trash } = library
  const active = new Set(data.students.filter((s) => !s.archived).map((s) => s.id))
  const students = new Set(data.students.map((s) => s.id))
  if (
    !Array.isArray(courses) ||
    !courses.every((c) => validCourse(c, active)) ||
    new Set(courses.map((c) => c.id)).size !== courses.length ||
    !Array.isArray(pending) ||
    !pending.every((p) => p && validMedia(p.media) && Number.isSafeInteger(p.createdAt)) ||
    !Array.isArray(trash) ||
    !trash.every(validMedia) ||
    !Array.isArray(progress)
  )
    return false
  const lessons = courses.flatMap((c) => c.lessons)
  const ids = new Set(lessons.map((l) => l.id))
  const media = [...lessons, ...pending].map((l) => l.media).concat(trash)
  if (ids.size !== lessons.length || new Set(media).size !== media.length) return false
  return progress.every(
    (p) =>
      p &&
      students.has(p.studentId) &&
      ids.has(p.lessonId) &&
      validPosition(p.position) &&
      typeof p.completed === 'boolean' &&
      Number.isSafeInteger(p.updatedAt),
  )
}

export function retainedLibrary(library, data, restore) {
  if (!library) return
  const active = new Set(data.students.filter((s) => !s.archived).map((s) => s.id))
  const students = new Set(data.students.map((s) => s.id))
  return {
    ...library,
    courses: library.courses.map((course) => {
      const studentIds = restore ? [] : course.studentIds.filter((id) => active.has(id))
      return studentIds.length === course.studentIds.length
        ? course
        : { ...course, studentIds, version: randomUUID() }
    }),
    progress: library.progress.filter((p) => students.has(p.studentId)),
  }
}
