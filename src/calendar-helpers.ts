import jalaali from 'jalaali-js'
import { addDays, weekStart } from './dates.ts'
import type { Lesson } from './model.ts'

export type View = 'day' | 'week' | 'month'

export function jalaliDate(day: string) {
  return jalaali.toJalaali(+day.slice(0, 4), +day.slice(5, 7), +day.slice(8))
}

export function moveDate(day: string, view: View, steps: number) {
  if (view !== 'month') return addDays(day, steps * (view === 'week' ? 7 : 1))
  const { jy, jm, jd } = jalaliDate(day)
  const index = jy * 12 + jm - 1 + steps
  const y = Math.floor(index / 12)
  const m = (index % 12) + 1
  const date = jalaali.toGregorian(y, m, Math.min(jd, jalaali.jalaaliMonthLength(y, m)))
  return new Date(Date.UTC(date.gy, date.gm - 1, date.gd)).toISOString().slice(0, 10)
}

export function visibleDates(day: string, view: View) {
  if (view === 'day') return [day]
  if (view === 'week') return Array.from({ length: 7 }, (_, i) => addDays(weekStart(day), i))
  const { jy, jm, jd } = jalaliDate(day)
  const first = addDays(day, 1 - jd)
  return Array.from({ length: jalaali.jalaaliMonthLength(jy, jm) }, (_, i) => addDays(first, i))
}

export function startMinutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
}

export function blocksTime(lesson: Lesson) {
  return lesson.status === 'planned' || lesson.status === 'held'
}

export function conflicts(lesson: Lesson, rows: Lesson[]) {
  if (!blocksTime(lesson)) return []
  const from = startMinutes(lesson.time)
  return rows.filter((other) => {
    if (lesson.id === other.id || lesson.date !== other.date || !blocksTime(other)) return false
    const start = startMinutes(other.time)
    return start < from + lesson.minutes && from < start + other.minutes
  })
}

// Calculate the complement of merged busy intervals in a single day's working hours.
export function freeSlots(rows: Lesson[], from: number, to: number) {
  const slots: { start: number; end: number }[] = []
  let cursor = from
  const busy = rows.filter(blocksTime).sort((a, b) => a.time.localeCompare(b.time))
  for (const lesson of busy) {
    const start = startMinutes(lesson.time)
    if (start >= to) break
    if (start > cursor) slots.push({ start: cursor, end: start })
    cursor = Math.max(cursor, start + lesson.minutes)
  }
  if (cursor < to) slots.push({ start: cursor, end: to })
  return slots
}
