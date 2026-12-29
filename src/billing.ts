import type { Lesson, Student } from './model.ts'
import { rateOn } from './terms.ts'
import { fa, fullDate } from './dates.ts'

const month = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  year: 'numeric',
  month: 'numeric',
  timeZone: 'UTC',
})
type Block = { first: Lesson; used: number; size?: number; sequence: number }
const period = (l: Lesson) =>
  l.plan?.mode === 'monthly'
    ? 'month/' + month.format(new Date(l.date))
    : l.plan?.mode === 'package'
      ? 'pack/' + l.plan.date + '/' + l.plan.size
      : ''

// Work from immutable terms stored with each class. Only held classes consume
// seats. Backfilling, moving or cancelling one cannot create a second bill.
export function billing(ordered: Lesson[]) {
  const blocks = new Map<string, Block>()
  const membership = new Map<string, Block>()
  const positions = new Map<string, number>()
  const reserved = new Map<string, Block>()
  for (const l of ordered) {
    if (!l.plan || l.status !== 'held') continue
    const key = period(l)
    let block = blocks.get(key)
    if (!block || (block.size && block.used === block.size)) {
      block = { first: l, used: 0, size: l.plan.size, sequence: (block?.sequence ?? 0) + 1 }
      blocks.set(key, block)
    }
    positions.set(l.id, ++block.used)
    membership.set(l.id, block)
  }
  function next(l: Lesson) {
    const key = period(l)
    const current = blocks.get(key)
    if (current && (!current.size || current.used < current.size)) return current
    return reserved.get(key)
  }
  for (const l of ordered) {
    if (!l.plan || l.status !== 'planned') continue
    const key = period(l)
    let block = next(l)
    if (!block) {
      block = { first: l, used: 0, size: l.plan.size, sequence: (blocks.get(key)?.sequence ?? 0) + 1 }
      reserved.set(key, block)
    }
    membership.set(l.id, block)
  }
  const group = (l: Lesson) =>
    membership.get(l.id) ?? (l.plan && l.status === 'planned' ? next(l) : undefined)
  const owner = (l: Lesson) => group(l)?.first ?? l
  const charge = (l: Lesson) => (owner(l).id === l.id ? l.fee : 0)
  function label(l: Lesson) {
    if (!l.plan || (l.status !== 'planned' && l.status !== 'held')) return ''
    const block = group(l)
    const position = positions.get(l.id)
    const title =
      l.plan.mode === 'monthly'
        ? 'شهریهٔ ماهانه'
        : 'بستهٔ ' + fa(l.plan.size!) + ' جلسه‌ای' + (position ? ' · جلسهٔ ' + fa(position) : '')
    return block && block.first.id !== l.id ? title + ' · همراه ' + fullDate(block.first.date) : title
  }
  function currentPackage(student: Student, date: string) {
    const plan = rateOn(student, date)
    if (plan.mode !== 'package' || !plan.size) return
    const key = 'pack/' + plan.date + '/' + plan.size
    const block = reserved.get(key) ?? blocks.get(key)
    const used = block?.used ?? 0
    return { size: plan.size, used, left: plan.size - used, sequence: block?.sequence ?? 1 }
  }
  return { owner, charge, label, currentPackage }
}
