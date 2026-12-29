// Keep this boundary in sync with src/model.ts. Reject whole mutations on errors.
// Older clients and encrypted offline copies may carry the weak tag of a
// compressed response. Writes still use the storage layer's own strong ETag.
export function sameRevision(submitted, current) {
  return submitted === current || (current.startsWith('"') && submitted === 'W/' + current)
}

// Keep historical duplicates readable and repairable. Only a save that introduces
// a new collision or a second charge for the same start time must be rejected.
export function hasNewLessonCollision(before, after) {
  if (before === after) return false
  const active = (l) => l.status === 'planned' || l.status === 'held'
  const start = (l) => [l.studentId, l.date, l.time].join('/')
  const original = new Map(before.filter(active).map((l) => [l.id, l]))
  const seen = new Map()
  for (const row of after) {
    if (!active(row)) continue
    const key = start(row)
    const first = seen.get(key)
    if (first) {
      const bothHeld = first.status === 'held' && row.status === 'held'
      for (const id of [first.id, row.id]) {
        const old = original.get(id)
        if (!old || start(old) !== key || (bothHeld && old.status !== 'held')) return true
      }
    }
    // Compare against a held row first, even if a planned row is in between.
    if (!first || row.status === 'held') seen.set(key, row)
  }
  return false
}

const text = (value, limit = 256) => typeof value === 'string' && value.length <= limit
const id = (value) => text(value) && value.trim().length > 0
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max
const time = (value) => text(value, 5) && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
const fee = (value) => integer(value, 0, 1_000_000_000_000)

function date(value) {
  if (!text(value, 10) || !/^\d{4}-\d\d-\d\d$/.test(value)) return false
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function validSlotKey(key) {
  return text(key, 16) && key[10] === '/' && date(key.slice(0, 10)) && time(key.slice(11))
}

function fields(row, names, optional = []) {
  return (
    row &&
    typeof row === 'object' &&
    !Array.isArray(row) &&
    Object.keys(row).every((key) => names.includes(key) || optional.includes(key)) &&
    names.every((key) => Object.hasOwn(row, key))
  )
}

function slot(row) {
  return (
    fields(row, ['day', 'time', 'minutes']) &&
    integer(row.day, 0, 6) &&
    time(row.time) &&
    integer(row.minutes, 1, 1440)
  )
}

function rate(r) {
  return (
    fields(r, ['date', 'fee'], ['mode', 'size', 'discount']) &&
    date(r.date) &&
    fee(r.fee) &&
    (r.mode === undefined || ['session', 'hour', 'monthly', 'package'].includes(r.mode)) &&
    (r.discount === undefined || integer(r.discount, 0, 100)) &&
    (r.mode === 'package' ? [4, 8, 12].includes(r.size) : r.size === undefined)
  )
}

function learning(v) {
  return (
    fields(v, ['level', 'notes', 'projects', 'strengths', 'focus', 'topics']) &&
    text(v.level) &&
    [v.notes, v.projects, v.strengths, v.focus].every((t) => text(t, 10000)) &&
    collection(
      v.topics,
      (row) =>
        fields(row, ['id', 'title', 'state']) &&
        id(row.title) &&
        ['todo', 'current', 'done'].includes(row.state),
    )
  )
}
function format(row) {
  if (row.online !== undefined && typeof row.online !== 'boolean') return false
  if (row.meeting === undefined || row.meeting === '') return true
  return (
    text(row.meeting, 1500) && URL.canParse(row.meeting) && new URL(row.meeting).protocol === 'https:'
  )
}
function student(row) {
  return (
    fields(
      row,
      ['id', 'name', 'age', 'grade', 'phone', 'subject', 'fee', 'slots', 'start', 'archived'],
      [
        'guardian',
        'guardianPhone',
        'joined',
        'learning',
        'online',
        'meeting',
        'birthday',
        'rates',
        'schedules',
        'skippedSlots',
      ],
    ) &&
    (row.skippedSlots === undefined ||
      (Array.isArray(row.skippedSlots) &&
        row.skippedSlots.every(validSlotKey) &&
        new Set(row.skippedSlots).size === row.skippedSlots.length)) &&
    (row.birthday === undefined || date(row.birthday)) &&
    (row.rates === undefined || (Array.isArray(row.rates) && row.rates.every(rate))) &&
    (row.schedules === undefined ||
      (Array.isArray(row.schedules) &&
        row.schedules.every(
          (v) =>
            fields(v, ['date', 'slots']) &&
            date(v.date) &&
            Array.isArray(v.slots) &&
            v.slots.every(slot),
        ))) &&
    (row.guardian === undefined || text(row.guardian)) &&
    (row.guardianPhone === undefined || text(row.guardianPhone)) &&
    (row.joined === undefined || date(row.joined)) &&
    (row.learning === undefined || learning(row.learning)) &&
    format(row) &&
    id(row.name) &&
    (row.age === null || integer(row.age, 0, 150)) &&
    text(row.grade) &&
    text(row.phone) &&
    text(row.subject) &&
    fee(row.fee) &&
    Array.isArray(row.slots) &&
    row.slots.every(slot) &&
    date(row.start) &&
    typeof row.archived === 'boolean'
  )
}

function lesson(row) {
  return (
    fields(
      row,
      ['id', 'studentId', 'date', 'time', 'minutes', 'status', 'fee', 'topic', 'homework'],
      ['completed', 'online', 'meeting', 'plan'],
    ) &&
    format(row) &&
    (row.plan === undefined || (rate(row.plan) && ['monthly', 'package'].includes(row.plan.mode))) &&
    (row.completed === undefined || typeof row.completed === 'boolean') &&
    date(row.date) &&
    time(row.time) &&
    integer(row.minutes, 1, 1440) &&
    ['planned', 'held', 'absent', 'cancelled'].includes(row.status) &&
    fee(row.fee) &&
    text(row.topic, 10000) &&
    text(row.homework, 10000)
  )
}

function payment(row) {
  return (
    fields(
      row,
      ['id', 'studentId', 'date', 'amount', 'lessonId', 'note'],
      ['method', 'reference', 'refundOf'],
    ) &&
    (row.method === undefined || ['cash', 'card', 'transfer', 'online', 'other'].includes(row.method)) &&
    (row.reference === undefined || text(row.reference, 100)) &&
    (row.refundOf === undefined || (id(row.refundOf) && row.lessonId === null)) &&
    date(row.date) &&
    fee(row.amount) &&
    row.amount > 0 &&
    (row.lessonId === null || id(row.lessonId)) &&
    text(row.note, 10000)
  )
}

function collection(rows, validate) {
  if (!Array.isArray(rows)) return false
  const keys = new Set()
  for (const row of rows) {
    if (!validate(row) || !id(row.id) || keys.has(row.id)) return false
    keys.add(row.id)
  }
  return true
}

export function validData(data) {
  if (!fields(data, ['students', 'lessons', 'payments']) || !collection(data.students, student))
    return false
  const owners = new Set(data.students.map((row) => row.id))
  if (!collection(data.lessons, (row) => lesson(row) && owners.has(row.studentId))) return false
  const recorded = new Map(data.lessons.map((row) => [row.id, row.studentId]))
  // Future recurring classes may not have a persisted record yet.
  if (
    !collection(
      data.payments,
      (row) =>
        payment(row) &&
        owners.has(row.studentId) &&
        (!recorded.has(row.lessonId) || recorded.get(row.lessonId) === row.studentId),
    )
  )
    return false
  const index = new Map(data.payments.map((p) => [p.id, p]))
  const totals = new Map()
  for (const p of data.payments) {
    if (!p.refundOf) continue
    const original = index.get(p.refundOf)
    if (!original || original.refundOf || original.studentId !== p.studentId || original.date > p.date)
      return false
    const amount = (totals.get(original.id) ?? 0) + p.amount
    if (amount > original.amount) return false
    totals.set(original.id, amount)
  }
  return true
}
