import { useState } from 'react'
import { CalendarDays, ClipboardCheck, Wallet, Banknote, ChevronLeft, Check } from 'lucide-react'
import type { Lesson, Payment, Student, Data } from './model'
import { Person, Empty } from './UI'
import { fa, fullDate, money, range } from './dates'
import { order, statusLabel } from './domain'
import { finished } from './LessonHistory'
import type { Ledger } from './payments'
import './today.css'

export function Today({
  data,
  planned,
  date,
  time,
  accounts,
  people,
  debts,
  edit,
  pay,
  complete,
  busy,
}: {
  data: Data
  planned: Lesson[]
  date: string
  time: string
  accounts: Map<string, Ledger>
  people: Map<string, Student>
  debts: Student[]
  edit: (l: Lesson) => void
  pay: (s: Student, p?: Payment) => void
  complete: (l: Lesson) => void
  busy: boolean
}) {
  const [active, setActive] = useState('')
  const [limit, more] = useState(6)
  const held = data.lessons.filter((l) => l.status === 'held' && !people.get(l.studentId)?.archived)
  const classes = [
    ...planned.filter((l) => l.date === date),
    ...held.filter((l) => l.date === date),
  ].sort(order)
  const work = held.filter((l) => l.homework.trim() && !l.completed).sort(order)
  const cash = data.payments.filter((p) => p.date === date).reverse()
  const income = cash.reduce((sum, p) => sum + (p.refundOf ? -p.amount : p.amount), 0)
  const cards = [
    {
      id: 'classes',
      label: 'کلاس‌های امروز',
      value: fa(classes.length),
      icon: CalendarDays,
      total: classes.length,
    },
    {
      id: 'work',
      label: 'تکالیف باز',
      value: fa(work.length),
      icon: ClipboardCheck,
      total: work.length,
    },
    {
      id: 'debt',
      label: 'پیگیری شهریه',
      value: fa(debts.length) + ' نفر',
      icon: Wallet,
      total: debts.length,
    },
    {
      id: 'cash',
      label: 'خالص دریافتی امروز',
      value: money(income),
      icon: Banknote,
      total: cash.length,
    },
  ]
  const selected = cards.find((v) => v.id === active)
  return (
    <section className="card daily">
      <div className="daily-tiles">
        {cards.map(({ id, label, value, icon: Icon }) => (
          <button
            type="button"
            key={id}
            aria-expanded={id === active}
            onClick={() => {
              setActive(id === active ? '' : id)
              more(6)
            }}
          >
            <span>
              <Icon />
              {label}
            </span>
            <b>{value}</b>
          </button>
        ))}
      </div>
      {selected && (
        <div className="daily-list">
          {active === 'classes' &&
            classes.slice(0, limit).map((l) => (
              <button className="row" key={l.id} onClick={() => edit(l)}>
                <Person s={people.get(l.studentId)!} sub={range(l)} />
                <span>
                  {l.status === 'planned' && finished(l, date, time)
                    ? 'ثبت نتیجه'
                    : statusLabel[l.status]}{' '}
                  <ChevronLeft />
                </span>
              </button>
            ))}
          {active === 'work' &&
            work.slice(0, limit).map((l) => (
              <div key={l.id} className="daily-line">
                <button className="row" onClick={() => edit(l)}>
                  <Person
                    s={people.get(l.studentId)!}
                    sub={
                      <>
                        {fullDate(l.date)}
                        <span className="daily-task">{l.homework}</span>
                      </>
                    }
                  />
                </button>
                <button className="link" disabled={busy} onClick={() => complete(l)}>
                  <Check />
                  انجام شد
                </button>
              </div>
            ))}
          {active === 'debt' &&
            debts.slice(0, limit).map((s) => {
              const a = accounts.get(s.id)!
              const unpaid = a.held.filter((l) => a.due(l) > 0)
              return (
                <button className="row" key={s.id} onClick={() => pay(s)}>
                  <Person s={s} sub={fa(unpaid.length) + ' جلسه از ' + fullDate(unpaid[0]!.date)} />
                  <span>
                    <b className="debt">{money(a.debt)}</b>
                    <small>ثبت پرداخت</small>
                  </span>
                </button>
              )
            })}
          {active === 'cash' &&
            cash.slice(0, limit).map((p) => {
              const s = people.get(p.studentId)!
              return (
                <button key={p.id} className="row" disabled={s.archived} onClick={() => pay(s, p)}>
                  <Person s={s} sub={p.refundOf ? 'بازپرداخت' : p.note || 'رسید پرداخت'} />
                  <b className={p.refundOf ? 'debt' : 'success'}>{money(p.amount)}</b>
                </button>
              )
            })}
          {!selected.total && (
            <Empty>
              {
                {
                  classes: 'امروز کلاسی ندارید.',
                  work: 'تکلیف بازی نمانده است.',
                  debt: 'بدهی بازی وجود ندارد.',
                  cash: 'امروز تراکنشی ثبت نشده است.',
                }[active]
              }
            </Empty>
          )}
          {selected.total > limit && (
            <button className="link" onClick={() => more(limit + 12)}>
              نمایش بیشتر
            </button>
          )}
        </div>
      )}
    </section>
  )
}
