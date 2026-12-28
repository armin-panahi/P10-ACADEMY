import { blocksTime } from './calendar-helpers.ts'
import { slotId } from './domain.ts'
import type { Data, Lesson } from './model.ts'

// Only inspect persisted rows. A recurring suggestion is never a second charge.
export function duplicateLessons(lessons: Lesson[]) {
  const slots = new Map<string, Lesson[]>()
  for (const row of lessons) {
    if (!blocksTime(row)) continue
    const key = slotId(row)
    if (!slots.has(key)) slots.set(key, [])
    slots.get(key)!.push(row)
  }
  return [...slots.values()].filter((group) => group.length > 1)
}

// This only builds a preview. Persist the full change with the reviewed
// revision after confirmation, never as a side effect of reading a ledger.
export function previewLessonMerge(data: Data, key: string) {
  const rows = data.lessons.filter((l) => blocksTime(l) && slotId(l) === key)
  const first = rows[0]
  if (!first || rows.length < 2) return { rows, error: 'جلسه تکراری پیدا نشد.' }
  // A moved occurrence owns its original weekly slot even if it is now
  // scheduled on another day. Dropping its ID would recreate the old class.
  const recurring = rows.filter((l) => l.id.startsWith(l.studentId + '/'))
  if (recurring.length > 1)
    return { rows, error: 'این جلسه‌ها از نوبت‌های هفتگی متفاوتی آمده‌اند. زمان هر کدام را بررسی کنید.' }
  if (rows.some((l) => l.fee !== first.fee || l.minutes !== first.minutes))
    return {
      rows,
      error: 'شهریه یا مدت جلسه‌ها متفاوت است. ابتدا مبلغ و زمان درست را در هر ردیف ثبت کنید.',
    }
  const distinct = (values: string[]) => new Set(values.filter(Boolean)).size > 1
  if (distinct(rows.map((l) => l.topic)) || distinct(rows.map((l) => l.homework)))
    return {
      rows,
      error: 'مبحث یا تکلیف جلسه‌ها متفاوت است. پیش از ادغام، نوشته‌های هر دو ردیف را بررسی کنید.',
    }
  if (rows.some((l) => !!l.online !== !!first.online) || distinct(rows.map((l) => l.meeting ?? '')))
    return { rows, error: 'نوع کلاس یا لینک ورود متفاوت است. ابتدا اطلاعات هر ردیف را بررسی کنید.' }
  const keep = recurring[0] ?? first
  const merged: Lesson = {
    ...keep,
    status: rows.some((l) => l.status === 'held') ? 'held' : 'planned',
    topic: rows.find((l) => l.topic)?.topic ?? '',
    homework: rows.find((l) => l.homework)?.homework ?? '',
  }
  if (rows.some((l) => l.completed)) merged.completed = true
  const meeting = rows.find((l) => l.meeting)?.meeting
  if (meeting) merged.meeting = meeting
  const removed = new Set(rows.filter((l) => l !== keep).map((l) => l.id))
  const updated: Data = {
    ...data,
    lessons: data.lessons.filter((l) => !removed.has(l.id)).map((l) => (l === keep ? merged : l)),
    payments: data.payments.map((p) =>
      p.studentId === first.studentId && p.lessonId && removed.has(p.lessonId)
        ? { ...p, lessonId: keep.id }
        : p,
    ),
  }
  return { rows, merged, updated }
}
