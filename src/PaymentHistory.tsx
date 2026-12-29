import { useState } from 'react'
import { CalendarDays, Pencil, Trash2, Wallet, ReceiptText } from 'lucide-react'
import { receiptNumber } from './receipt-number'
import { methods } from './payments'
import { account, statusLabel } from './domain'
import { duplicateLessons } from './lesson-duplicates'
import { fa, fullDate, latin, money } from './dates'
import { receiptDetails, removePayment, type Ledger } from './payments'
import type { Data, Lesson, Payment, Student } from './model'
import { Empty } from './UI'
import './payments.css'

type Receipt = ReturnType<typeof receiptDetails>
const label = (l: Lesson) => fullDate(l.date) + ' · ساعت ' + fa(l.time)

export function ReceiptBreakdown({
  receipt,
  focus,
  compact,
}: {
  receipt: Receipt
  focus?: string
  compact?: boolean
}) {
  const { parts, credit, source, missing, payment, refunded } = receipt
  const visible =
    compact && parts.length > 3
      ? focus
        ? parts.filter(({ lesson }) => lesson.id === focus)
        : parts.slice(0, 2)
      : parts
  return (
    <span className="receipt-parts">
      {payment.refundOf && (
        <small>
          بازپرداخت بابت رسید <bdi>{receiptNumber(payment.refundOf)}</bdi>
        </small>
      )}
      {refunded > 0 && (
        <small>
          بازپرداخت شده · {money(refunded)} — خالص دریافتی · {money(payment.amount - refunded)}
        </small>
      )}
      {source && (
        <small>
          جلسهٔ اولیه · {label(source)} · {statusLabel[source.status]}
        </small>
      )}
      {missing && <small>جلسهٔ اولیه در پرونده موجود نیست.</small>}
      {visible.map(({ lesson, amount }) => (
        <span className={focus === lesson.id ? 'receipt-match' : ''} key={lesson.id}>
          <CalendarDays aria-hidden="true" />
          <span>
            {lesson.status === 'planned' ? 'پیش‌پرداخت' : 'جلسه'} {label(lesson)}
            {lesson.topic && <small title={lesson.topic}>{lesson.topic}</small>}
          </span>
          <b>{money(amount)}</b>
        </span>
      ))}
      {visible.length < parts.length && (
        <small>{fa(parts.length - visible.length)} جلسهٔ دیگر · برای دیدن همه روی رسید بزنید.</small>
      )}
      {credit > 0 && (
        <span>
          <Wallet aria-hidden="true" />
          <span>اعتبار برای جلسات بعدی</span>
          <b>{money(credit)}</b>
        </span>
      )}
    </span>
  )
}

export function PaymentImpact({ before, after }: { before: Ledger; after: Ledger }) {
  const credit = (a: Ledger) => a.prepaid + a.credit
  const reopened = after.held.filter((l) => after.due(l) > before.due(l))
  if (!reopened.length && before.debt === after.debt && credit(before) === credit(after)) return null
  return (
    <div className="receipt-impact">
      {before.debt !== after.debt && (
        <span>
          بدهی دانش‌آموز{' '}
          <b>
            از {money(before.debt)} به {money(after.debt)}
          </b>
        </span>
      )}
      {credit(before) !== credit(after) && (
        <span>
          اعتبار و پیش‌پرداخت{' '}
          <b>
            از {money(credit(before))} به {money(credit(after))}
          </b>
        </span>
      )}
      {reopened.map((l) => (
        <small key={l.id} className="debt">
          ماندهٔ جلسهٔ {label(l)} · {money(after.due(l))}
        </small>
      ))}
    </div>
  )
}

export function DeletePayment({
  data,
  student,
  payment,
  busy,
  cancel,
  save,
}: {
  data: Data
  student: Student
  payment: Payment
  busy: boolean
  cancel: () => void
  save: (next: Data) => void
}) {
  const before = account(data, student.id)
  const saved = before.payments.find((p) => p.id === payment.id)
  if (!saved) return <p role="alert">این پرداخت دیگر در پرونده وجود ندارد.</p>
  if (before.refunded.has(saved.id))
    return <p role="alert">این رسید بازپرداخت دارد. ابتدا بازپرداخت‌های آن را بررسی کنید.</p>
  const next = removePayment(data, saved)
  return (
    <div className="stack">
      <div className="receipt-preview">
        <strong>
          {student.name} · {money(saved.amount)}
        </strong>
        <small>دریافت در {fullDate(saved.date)}</small>
        {saved.note && <small>{saved.note}</small>}
        <ReceiptBreakdown receipt={receiptDetails(before, saved)} />
      </div>
      <p>
        فقط این رسید حذف می‌شود. جلسه‌ها و بقیهٔ پرداخت‌ها می‌مانند و مانده‌حساب دوباره محاسبه می‌شود.
      </p>
      <PaymentImpact before={before} after={account(next, student.id)} />
      <button className="primary destructive" disabled={busy} onClick={() => save(next)}>
        {saved.refundOf ? 'تأیید حذف بازپرداخت' : 'تأیید حذف پرداخت'}
      </button>
      <button className="secondary" disabled={busy} onClick={cancel}>
        انصراف
      </button>
    </div>
  )
}

type Props = {
  payments: Payment[]
  people: Map<string, Student>
  accounts: Map<string, Ledger>
  profile?: Student
  pay: (l: Lesson) => void
  edit: (p: Payment) => void
  receipt: (p: Payment) => void
  remove: (p: Payment) => void
}

const normalize = (s: string) =>
  latin(s)
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[٬,،\s\u200c]/g, '')
const pageSize = 12

export function PaymentHistory({
  payments,
  people,
  accounts,
  profile,
  pay,
  edit,
  remove,
  receipt: openReceipt,
}: Props) {
  const [filter, setFilter] = useState('all')
  const [lesson, setLesson] = useState('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(pageSize)
  const ledger = profile && accounts.get(profile.id)
  const lessons =
    ledger?.lessons
      .filter((l) => l.fee > 0 && (l.status === 'held' || l.status === 'planned'))
      .reverse() ?? []
  if (!payments.length && !lessons.length) return <Empty>پرداختی ثبت نشده است.</Empty>
  const receipts = payments.map((p) => receiptDetails(accounts.get(p.studentId)!, p))
  const selected = lessons.find((l) => l.id === lesson)
  const focus = selected && ledger ? ledger.bill.owner(selected).id : ''
  const duplicate =
    selected &&
    ledger &&
    duplicateLessons(ledger.lessons).some(
      (group) => group.includes(selected) || group.includes(ledger.bill.owner(selected)),
    )
  const search = normalize(query)
  const matches = receipts.filter(({ payment: p, parts }) => {
    if (focus && ledger) {
      const source = p.refundOf ? payments.find((value) => value.id === p.refundOf) : p
      const allocated = source && ledger.allocated.get(source.id)
      if (
        !allocated?.some((part) => part.lesson.id === focus) &&
        source?.lessonId !== selected?.id &&
        source?.lessonId !== focus
      )
        return false
    }
    if (!search) return true
    return [
      people.get(p.studentId)!.name,
      p.note,
      p.reference ?? '',
      receiptNumber(p.id),
      String(p.amount),
      fullDate(p.date),
      ...parts.flatMap(({ lesson: l }) => [label(l), l.topic]),
    ].some((value) => normalize(value).includes(search))
  })
  const groups = [
    { key: 'all', title: 'همهٔ پرداخت‌ها', rows: matches },
    {
      key: 'held',
      title: 'جلسات برگزارشده',
      rows: matches.filter((r) => r.parts.some((v) => v.lesson.status === 'held')),
    },
    {
      key: 'prepaid',
      title: 'پیش‌پرداخت‌ها',
      rows: matches.filter((r) => r.parts.some((v) => v.lesson.status === 'planned')),
    },
    { key: 'credit', title: 'دارای اعتبار', rows: matches.filter((r) => r.credit > 0) },
    { key: 'refund', title: 'بازپرداخت‌ها', rows: matches.filter((r) => r.payment.refundOf) },
    { key: 'multiple', title: 'چند جلسه‌ای', rows: matches.filter((r) => r.parts.length > 1) },
  ]
  const rows = groups.find((g) => g.key === filter)!.rows
  return (
    <div className="receipt-history">
      <div className="receipt-filter">
        <select
          aria-label="نمایش پرداخت‌ها"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value)
            setLimit(pageSize)
          }}
        >
          {groups.map((g) => (
            <option key={g.key} value={g.key}>
              {g.title} ({fa(g.rows.length)})
            </option>
          ))}
        </select>
        {profile ? (
          lessons.length > 0 && (
            <select
              aria-label="پرداخت‌های یک جلسه"
              value={selected?.id ?? ''}
              onChange={(e) => {
                setLesson(e.target.value)
                setFilter('all')
                setLimit(pageSize)
              }}
            >
              <option value="">همهٔ جلسات</option>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {label(l)}
                  {l.status === 'planned' ? ' · برنامه‌ریزی‌شده' : ''}
                </option>
              ))}
            </select>
          )
        ) : (
          <input
            type="search"
            aria-label="جست‌وجوی پرداخت‌ها"
            placeholder="نام دانش‌آموز، مبلغ یا یادداشت"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(pageSize)
            }}
          />
        )}
      </div>
      {selected && profile && ledger && (
        <div className="lesson-overview receipt-balance">
          <div>
            <b>
              {selected.plan ? 'پرداختی طرح' : 'پرداختی این جلسه'} · {money(ledger.paid.get(focus) ?? 0)}
            </b>
            <small>
              {ledger.due(ledger.bill.owner(selected))
                ? 'مانده · ' + money(ledger.due(ledger.bill.owner(selected)))
                : 'تسویه شده'}
            </small>
          </div>
          {duplicate && <small className="debt">ابتدا جلسهٔ تکراری را در بخش جلسات بررسی کنید.</small>}
          {!profile.archived && !duplicate && ledger.due(ledger.bill.owner(selected)) > 0 && (
            <button type="button" className="primary" onClick={() => pay(ledger.bill.owner(selected))}>
              {ledger.bill.owner(selected).status === 'planned' ? 'ثبت پیش‌پرداخت' : 'پرداخت این جلسه'}
            </button>
          )}
        </div>
      )}
      {rows.slice(0, limit).map((receipt) => {
        const p = receipt.payment
        const student = people.get(p.studentId)!
        const description = student.name + ' در ' + fullDate(p.date) + ' به مبلغ ' + money(p.amount)
        return (
          <div className="receipt-entry" key={p.id}>
            <button
              type="button"
              className="row receipt-edit"
              title={student.archived ? undefined : 'ویرایش پرداخت'}
              disabled={student.archived}
              onClick={() => edit(p)}
            >
              <span className="receipt-heading">
                {!profile && <b>{student.name}</b>}
                <span>
                  {p.refundOf ? 'بازپرداخت در ' : 'دریافت در '}
                  {fullDate(p.date)}
                </span>
                <b className={p.refundOf ? 'debt' : 'success'}>{money(p.amount)}</b>
                {!student.archived && (
                  <span className="link">
                    <Pencil />
                    ویرایش
                  </span>
                )}
              </span>
              <ReceiptBreakdown receipt={receipt} focus={focus} compact={!student.archived} />
              {(p.method || p.reference) && (
                <small>
                  {p.method && methods[p.method]}{' '}
                  {p.reference && (
                    <>
                      {' '}
                      · پیگیری <bdi>{p.reference}</bdi>
                    </>
                  )}
                </small>
              )}
              {p.note && (
                <small className="receipt-note" title={p.note}>
                  {p.note}
                </small>
              )}
            </button>
            <div className="receipt-actions">
              <button
                type="button"
                className="icon"
                title="مشاهده رسید"
                aria-label={'مشاهده رسید ' + description}
                onClick={() => openReceipt(p)}
              >
                <ReceiptText />
              </button>
              {!student.archived && !receipt.refunded && (
                <button
                  type="button"
                  className="icon receipt-remove"
                  title={p.refundOf ? 'حذف بازپرداخت' : 'حذف پرداخت'}
                  aria-label={(p.refundOf ? 'حذف بازپرداخت ' : 'حذف پرداخت ') + description}
                  onClick={() => remove(p)}
                >
                  <Trash2 />
                </button>
              )}
            </div>
          </div>
        )
      })}
      {!rows.length && filter === 'all' && !query && !focus ? (
        <Empty>
          هنوز پرداختی ثبت نشده است. برای پرداخت یک کلاس، آن را از فهرست «همهٔ جلسات» انتخاب کنید.
        </Empty>
      ) : (
        !rows.length && (
          <Empty>
            {focus && filter === 'all'
              ? 'هنوز پرداختی برای این جلسه ثبت نشده است.'
              : 'پرداختی با این مشخصات پیدا نشد.'}
            <button
              type="button"
              className="link"
              onClick={() => {
                setQuery('')
                setLesson('')
                setFilter('all')
                setLimit(pageSize)
              }}
            >
              نمایش همهٔ پرداخت‌ها
            </button>
          </Empty>
        )
      )}
      {rows.length > limit && (
        <button type="button" className="link" onClick={() => setLimit(limit + pageSize)}>
          نمایش پرداخت‌های بیشتر
        </button>
      )}
    </div>
  )
}
