import jalaali from 'jalaali-js'
import type { Data, Payment, Student } from './model.ts'
import { addDays, fa, weekStart } from './dates.ts'
import { account, schedule } from './domain.ts'
import { receiptNumber } from './receipt-number.ts'
import { methods } from './payments.ts'

const monthFormat = new Intl.DateTimeFormat('fa-IR', { timeZone: 'UTC', month: 'long' })
const jalaliFormat = new Intl.DateTimeFormat('fa-IR', {
  timeZone: 'UTC',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})
export const jalaliDate = (iso: string) => jalaliFormat.format(new Date(iso))

function firstDay(year: number, month: number) {
  const { gy, gm, gd } = jalaali.toGregorian(year, month, 1)
  return new Date(Date.UTC(gy, gm - 1, gd)).toISOString().slice(0, 10)
}

export function monthAt(date: string, offset = 0) {
  const { jy, jm } = jalaali.toJalaali(+date.slice(0, 4), +date.slice(5, 7), +date.slice(8))
  const index = jy * 12 + jm - 1 + offset
  const year = Math.floor(index / 12)
  const month = (index % 12) + 1
  const start = firstDay(year, month)
  const end = addDays(start, jalaali.jalaaliMonthLength(year, month) - 1)
  return { start, end, year, title: monthFormat.format(new Date(start)) + ' ' + fa(year) }
}

function income(payments: Payment[], start: string, end: string) {
  return payments.reduce(
    (sum, p) => sum + (p.date >= start && p.date <= end ? (p.refundOf ? -p.amount : p.amount) : 0),
    0,
  )
}

// Cash receipts and scheduled fees describe different events. Never add them together.
export function overview(data: Data, now: string) {
  const current = monthAt(now)
  const next = monthAt(now, 1)
  const upcoming = schedule(data, next.start, next.end).filter((l) => l.status === 'planned')
  // Simulate attendance only for estimating group fees, never persist the projection.
  const forecast = {
    ...data,
    payments: [],
    lessons: [
      ...data.lessons.filter((l) => l.status === 'held'),
      ...upcoming.map((l) => ({ ...l, status: 'held' as const })),
    ],
  }
  let plans = 0
  let debt = 0
  let archivedDebt = 0
  for (const student of data.students) {
    const projection = account(forecast, student.id)
    for (const l of upcoming) if (l.studentId === student.id) plans += projection.bill.charge(l)
    const balance = account(data, student.id).debt
    if (student.archived) archivedDebt += balance
    else debt += balance
  }
  return {
    day: income(data.payments, now, now),
    week: income(data.payments, weekStart(now), now),
    month: income(data.payments, current.start, now),
    year: income(data.payments, firstDay(current.year, 1), now),
    debt,
    archivedDebt,
    plans,
    forecastMonth: next.title,
    count: upcoming.length,
  }
}

export function receipts(data: Data, now: string, offset: number) {
  const selected = monthAt(now, offset)
  const months = Array.from({ length: 6 }, (_, index) => {
    const period = monthAt(now, offset - index)
    return { ...period, total: income(data.payments, period.start, period.end < now ? period.end : now) }
  })
  const students = new Map(data.students.map((s) => [s.id, s]))
  const rows = data.payments
    .filter((p) => p.date >= selected.start && p.date <= selected.end && p.date <= now)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((p) => ({ payment: p, student: students.get(p.studentId)! }))
  const total = months[0]!.total
  const change = total - months[1]!.total
  return { selected, total, months, change, rows }
}

// Quote every cell, strip hidden line breaks, and keep user input literal in Excel.
function csvCell(value: string | number) {
  const text = String(value).replace(/[\u0000-\u001f]/g, ' ')
  const literal = /^[\s\p{Cf}]*[=+@\-＝＋＠－]/u.test(text) ? "'" + text : text
  return '"' + literal.replaceAll('"', '""') + '"'
}

export function paymentsCSV(rows: { payment: Payment; student: Student }[]) {
  const content = [
    [
      'تاریخ شمسی',
      'تاریخ میلادی',
      'دانش‌آموز',
      'وضعیت پرونده',
      'دریافت (تومان)',
      'یادداشت',
      'نوع تراکنش',
      'شماره رسید',
      'روش',
      'پیگیری',
      'رسید اصلی',
    ],
    ...rows.map(({ payment: p, student: s }) => [
      jalaliDate(p.date),
      p.date,
      s.name,
      s.archived ? 'بایگانی' : 'فعال',
      p.refundOf ? -p.amount : p.amount,
      p.note,
      p.refundOf ? 'بازپرداخت' : 'پرداخت',
      receiptNumber(p.id),
      p.method ? methods[p.method] : '',
      p.reference ?? '',
      p.refundOf ? receiptNumber(p.refundOf) : '',
    ]),
  ]
  return '\uFEFF' + content.map((row) => row.map(csvCell).join(',')).join('\r\n')
}
