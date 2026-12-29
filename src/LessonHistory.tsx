import { useState } from 'react'
import { CalendarCheck, Trash2, Wallet } from 'lucide-react'
import type { Lesson, Student } from './model'
import { account, order, slotId, statusLabel } from './domain'
import { duplicateLessons } from './lesson-duplicates'
import { fa, fullDate, money, range } from './dates'
import { startMinutes } from './calendar-helpers'
import { Empty } from './UI'
import './lessons.css'

export function finished(l: Lesson, date: string, time: string) {
  return l.date < date || (l.date === date && startMinutes(l.time) + l.minutes <= startMinutes(time))
}

type Props = {
  student: Student
  ledger: ReturnType<typeof account>
  planned: Lesson[]
  date: string
  time: string
  edit: (l: Lesson) => void
  pay: (l: Lesson) => void
  remove: (l: Lesson) => void
}

export function LessonHistory({ student, ledger, planned, date, time, edit, pay, remove }: Props) {
  const [filter, setFilter] = useState('all')
  const [limit, setLimit] = useState(12)
  const stored = new Set(ledger.lessons.map((l) => l.id))
  const repeated = new Set(duplicateLessons(ledger.lessons).map((group) => slotId(group[0]!)))
  // The generated calendar only spans a few weeks. Also keep every saved
  // record outside that window, without adding the same lesson twice.
  const recent: Lesson[] = []
  const future: Lesson[] = []
  for (const l of [...ledger.lessons, ...planned.filter((l) => !stored.has(l.id))]) {
    if (l.status === 'planned' && !finished(l, date, time)) future.push(l)
    else recent.push(l)
  }
  recent.sort((a, b) => order(b, a))
  future.sort(order)
  const unpaid = recent.filter((l) => l.status === 'held' && ledger.due(l) > 0)
  const all = [...recent, ...future]
  if (!all.length) return <Empty>جلسه‌ای ثبت نشده است.</Empty>
  const groups = [
    { key: 'all', label: 'همهٔ جلسات', rows: all },
    { key: 'pending', label: 'در انتظار ثبت', rows: recent.filter((l) => l.status === 'planned') },
    { key: 'unpaid', label: 'تسویه‌نشده', rows: unpaid },
    { key: 'past', label: 'برگزارشده', rows: recent.filter((l) => l.status === 'held') },
    { key: 'upcoming', label: 'پیش رو', rows: future },
    {
      key: 'missed',
      label: 'لغو و غیبت',
      rows: recent.filter((l) => l.status === 'absent' || l.status === 'cancelled'),
    },
  ]
  const rows = groups.find((g) => g.key === filter)!.rows
  return (
    <div className="lesson-history">
      <div className="lesson-filter">
        <select
          aria-label="نمایش جلسات"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value)
            setLimit(12)
          }}
        >
          {groups.map((g) => (
            <option key={g.key} value={g.key}>
              {g.label}
              {g.key !== 'all' && ' (' + fa(g.rows.length) + ')'}
            </option>
          ))}
        </select>
        {unpaid.length > 0 && filter !== 'unpaid' && (
          <button
            type="button"
            className="link"
            onClick={() => {
              setLimit(12)
              setFilter('unpaid')
            }}
          >
            {fa(unpaid.length)} تسویه‌نشده
          </button>
        )}
      </div>
      {rows.slice(0, limit).map((l) => {
        const due = l.status === 'held' ? ledger.due(l) : 0
        const ready = l.status === 'planned' && finished(l, date, time) && !student.archived
        const collect = due > 0 && !repeated.has(slotId(l)) && !student.archived
        return (
          <div className="lesson-entry" key={l.id}>
            <button type="button" className="row" disabled={student.archived} onClick={() => edit(l)}>
              <span>
                <b>{fullDate(l.date)}</b>
                <small>{range(l)}</small>
                {l.plan && <small>{ledger.bill.label(l)}</small>}
                {l.topic && <small>{l.topic}</small>}
                {l.homework && (
                  <small>
                    {l.completed ? 'تکلیف انجام‌شده' : 'تکلیف'} · {l.homework}
                  </small>
                )}
              </span>
              <span className="when">
                {ready ? (
                  <span className="lesson-ready">
                    <CalendarCheck />
                    ثبت نتیجه
                  </span>
                ) : (
                  statusLabel[l.status]
                )}
                {l.status === 'held' && (
                  <small className={due ? 'debt' : 'success'}>
                    {due
                      ? money(due) + ' مانده'
                      : ledger.bill.owner(l).id !== l.id
                        ? 'تحت پوشش طرح'
                        : 'تسویه شده'}
                  </small>
                )}
                {l.status === 'planned' && ledger.paid.has(l.id) && (
                  <small className="success">پیش‌پرداخت {money(ledger.paid.get(l.id)!)}</small>
                )}
              </span>
            </button>
            {collect && (
              <button type="button" className="secondary lesson-collect" onClick={() => pay(l)}>
                <Wallet />
                پرداخت این جلسه
              </button>
            )}
            {stored.has(l.id) && !student.archived && (
              <button
                type="button"
                className="icon lesson-remove"
                title="حذف جلسه"
                aria-label={'حذف جلسه ' + fullDate(l.date) + ' ساعت ' + fa(l.time)}
                onClick={() => remove(l)}
              >
                <Trash2 />
              </button>
            )}
          </div>
        )
      })}
      {!rows.length && (
        <Empty>
          {filter === 'unpaid' ? 'همهٔ جلسه‌ها تسویه شده‌اند.' : 'جلسه‌ای با این وضعیت وجود ندارد.'}
          <button type="button" className="link" onClick={() => setFilter('all')}>
            نمایش همهٔ جلسات
          </button>
        </Empty>
      )}
      {rows.length > limit && (
        <button className="link" onClick={() => setLimit(limit + 12)}>
          نمایش جلسات بیشتر
        </button>
      )}
    </div>
  )
}
