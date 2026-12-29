import type { Rate, Slot, Student } from './model.ts'

// Older profiles can contain several edits on one day, or unsorted rates.
// The last entry on the applicable date wins, regardless of array order.
function active<T extends { date: string }>(entries: T[], date: string) {
  let latest: T | undefined
  for (const entry of entries) {
    if (entry.date <= date && (!latest || latest.date <= entry.date)) latest = entry
  }
  return latest
}

export function slotsOn(s: Student, date: string): Slot[] {
  if (date < s.start) return []
  if (!s.schedules?.length) return s.slots
  return active(s.schedules, date)?.slots ?? []
}

export function rateOn(s: Student, date: string): Rate {
  if (!s.rates?.length) return { date: s.joined ?? s.start, fee: s.fee }
  // A manually backfilled class can precede the student's first term.
  return active(s.rates, date) ?? s.rates.reduce((a, b) => (a.date < b.date ? a : b))
}

export function planOn(s: Student, date: string): Rate | undefined {
  const rate = rateOn(s, date)
  return rate.mode === 'monthly' || rate.mode === 'package' ? rate : undefined
}

export function ratePrice(rate: Rate, minutes = 60) {
  const duration = rate.mode === 'hour' ? minutes : 60
  // Round to whole tomans only once, after both prorating and discounting.
  return Math.round((rate.fee * duration * (100 - (rate.discount ?? 0))) / 6000)
}

export function feeOn(s: Student, date: string, minutes = 60) {
  return ratePrice(rateOn(s, date), minutes)
}

function revise<T extends { date: string }>(entries: T[], next: T) {
  return [...entries.filter((row) => row.date !== next.date), next].sort((a, b) =>
    a.date.localeCompare(b.date),
  )
}

export function sameRate(a: Rate, b: Rate) {
  return (
    a.fee === b.fee &&
    (a.mode ?? 'session') === (b.mode ?? 'session') &&
    (a.discount ?? 0) === (b.discount ?? 0) &&
    a.size === b.size
  )
}

// Persist the baseline before the first change. Scalar fields mirror the
// latest configured version for legacy views, including a future version.
export function withRate(s: Student, next: Rate): Student {
  if (sameRate(rateOn(s, next.date), next)) return s
  const base = s.rates?.length ? s.rates : [{ date: s.joined ?? s.start, fee: s.fee }]
  const rates = revise<Rate>(base, next)
  return { ...s, rates, fee: rates[rates.length - 1]!.fee }
}

export function withSchedule(s: Student, date: string, slots: Slot[]): Student {
  const previous = slotsOn(s, date)
  if (
    previous.length === slots.length &&
    previous.every(
      (row, i) =>
        row.day === slots[i]!.day && row.time === slots[i]!.time && row.minutes === slots[i]!.minutes,
    )
  )
    return s
  const base = s.schedules?.length ? s.schedules : [{ date: s.start, slots: s.slots }]
  const schedules = revise(base, { date, slots })
  return { ...s, schedules, slots: schedules[schedules.length - 1]!.slots }
}
