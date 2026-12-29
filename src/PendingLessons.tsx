import { useState, type ReactNode } from 'react'
import { addDays, fa } from './dates'
import { monthAt } from './reports-helpers'
import type { Lesson, Student } from './model'

export function PendingLessons({
  lessons,
  people,
  date,
  count,
  row,
}: {
  lessons: Lesson[]
  people: Map<string, Student>
  date: string
  count: number
  row: (lesson: Lesson) => ReactNode
}) {
  const [expanded, setExpanded] = useState(false)
  const [limit, setLimit] = useState(12)
  const [student, setStudent] = useState('')
  const [period, setPeriod] = useState('')
  const cutoff = addDays(date, -7)
  const recent = lessons.filter((l) => l.date >= cutoff)
  const periodStart = period === 'week' ? cutoff : period === 'month' ? monthAt(date).start : ''
  const filtered = expanded
    ? lessons.filter((l) => (!student || l.studentId === student) && l.date >= periodStart)
    : recent
  const ids = new Set(lessons.map((l) => l.studentId))
  return (
    <>
      {expanded && (
        <div className="receipt-filter">
          <select
            aria-label="دانش‌آموز برای ثبت نتیجه"
            value={student}
            onChange={(e) => {
              setStudent(e.target.value)
              setLimit(12)
            }}
          >
            <option value="">همهٔ دانش‌آموزان</option>
            {[...ids].map((id) => (
              <option key={id} value={id}>
                {people.get(id)?.name}
              </option>
            ))}
          </select>
          <select
            aria-label="بازهٔ ثبت نتیجه"
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value)
              setLimit(12)
            }}
          >
            <option value="">همهٔ تاریخ‌ها</option>
            <option value="week">امروز و هفت روز قبل</option>
            <option value="month">ماه جاری</option>
          </select>
        </div>
      )}
      {filtered.slice(0, expanded ? limit : count).map(row)}
      {expanded && !filtered.length && <small>در این بازه جلسه‌ای برای ثبت نتیجه نمانده است.</small>}
      {expanded && filtered.length > limit && (
        <button className="link" onClick={() => setLimit(limit + 12)}>
          جلسات قدیمی‌تر ({fa(filtered.length - limit)})
        </button>
      )}
      {!expanded && !recent.length && <small>فقط نوبت‌های قدیمی‌تر از هفت روز باقی مانده‌اند.</small>}
      <div>
        <button
          className="link"
          onClick={() => {
            setStudent('')
            setPeriod('')
            setLimit(12)
            setExpanded(!expanded)
          }}
        >
          {expanded ? 'بستن فیلترها' : 'همهٔ نوبت‌ها و فیلترها (' + fa(lessons.length) + ')'}
        </button>
      </div>
    </>
  )
}
