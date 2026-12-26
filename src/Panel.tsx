import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Archive,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Home,
  LogOut,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  Wallet,
  RotateCcw,
  ArrowRight,
} from 'lucide-react'
import type { Data, Student, Lesson, Payment } from './model'
import {
  addDays,
  fa,
  fullDate,
  money,
  nowTime,
  range,
  relative,
  shortDate,
  today,
  until,
  weekStart,
} from './dates'
import { account, order, removeStudent, replace, schedule, statusLabel } from './domain'
import { Brand } from './UI'
import { StudentForm } from './StudentForm'
import { LessonForm, PaymentForm } from './Forms'
import { Person, Card, Modal, Empty } from './UI'

const nav = [
  ['داشبورد', Home],
  ['دانش‌آموزان', Users],
  ['تقویم کلاس‌ها', CalendarDays],
  ['امور مالی', Wallet],
  ['بایگانی', Archive],
] as const
const days = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه']
type Dialog =
  | { kind: 'student'; s?: Student }
  | { kind: 'payment'; s?: Student; p?: Payment }
  | { kind: 'lesson'; s?: Student; l?: Lesson }
  | { kind: 'archive' | 'remove' | 'restore'; s: Student }

type Props = {
  data: Data
  busy: boolean
  error: string
  clear: () => void
  save: (data: Data) => Promise<boolean>
  logout: () => void
}
export default function Panel({ data, busy, error, save, logout, clear }: Props) {
  const [page, setPage] = useState(0)
  const [profile, setProfile] = useState('')
  const [query, setQuery] = useState('')
  const [week, setWeek] = useState(weekStart(today()))
  const [tab, setTab] = useState(0)
  const [modal, open] = useState<Dialog>()
  const [notice, notify] = useState('')
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((t) => t + 1), 30000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => notify(''), 2700)
    return () => clearTimeout(t)
  }, [notice])
  const active = data.students.filter((s) => !s.archived)
  const people = new Map(data.students.map((s) => [s.id, s]))
  const accounts = useMemo(() => new Map(data.students.map((s) => [s.id, account(data, s.id)])), [data])
  const ledger = (s: Student) => accounts.get(s.id)!
  const debts = active.filter((s) => ledger(s).debt).sort((a, b) => ledger(b).debt - ledger(a).debt)
  const date = today()
  const time = nowTime()
  const planned = useMemo(
    () => schedule(data, date, addDays(date, 35)).filter((l) => l.status === 'planned'),
    [data, date],
  )
  const finished = (l: Lesson) =>
    l.date === date && until(l.time, l.minutes) !== '00:00' && until(l.time, l.minutes) <= time
  const pending = planned.filter(finished)
  const upcoming = planned.filter((l) => !finished(l))
  const next = upcoming[0]
  const student = people.get(profile)
  function go(index: number, id = '') {
    setPage(index)
    setProfile(id)
    setQuery('')
    setTab(0)
    setWeek(weekStart(today()))
    clear()
    window.scrollTo(0, 0)
  }
  function close() {
    open(undefined)
    clear()
  }
  async function commit(nextData: Data, msg: string) {
    if (await save(nextData)) {
      close()
      notify(msg)
    }
  }
  function addStudent() {
    open({ kind: 'student' })
  }
  function lesson(l: Lesson) {
    open({ kind: 'lesson', s: people.get(l.studentId), l })
  }
  function visit(s: Student) {
    go(s.archived ? 4 : 1, s.id)
  }
  const buttonAdd = (
    <button className="primary" onClick={addStudent}>
      <Plus />
      افزودن دانش‌آموز
    </button>
  )
  const buttonLesson = (
    <button className="primary" onClick={() => open({ kind: 'lesson', s: student })}>
      <CalendarPlus />
      جلسه جدید
    </button>
  )
  const buttonPay = (
    <button className="primary" onClick={() => open({ kind: 'payment', s: student })}>
      <Plus />
      ثبت پرداخت
    </button>
  )

  function debtRow(s: Student) {
    const a = ledger(s)
    return (
      <button key={s.id} className="row" onClick={() => visit(s)}>
        <Person
          s={s}
          sub={
            page === 3 ? fa(a.held.filter((l) => a.due(l) > 0).length) + ' جلسه تسویه‌نشده' : undefined
          }
        />
        <b className="debt">{money(a.debt)}</b>
      </button>
    )
  }
  function agenda(l: Lesson) {
    return (
      <button key={l.id} className="row" onClick={() => lesson(l)}>
        <Person s={people.get(l.studentId)!} />
        <span className="when">
          {relative(l.date)}
          <small>{range(l)}</small>
        </span>
      </button>
    )
  }
  function dashboard() {
    const s = next && people.get(next.studentId)
    return (
      <>
        <section className="hero">
          <div>
            <strong>
              <Clock3 />
              {next ? 'کلاس بعدی' : 'برنامه کلاس‌ها'}
            </strong>
            <h2>{s?.name ?? (active.length ? 'کلاس نزدیکی ندارید' : 'به آکادمی خوش آمدید')}</h2>
            {next && s ? (
              <>
                <p>
                  <bdi>{s.subject}</bdi>
                  <i />
                  {relative(next.date)}، ساعت {range(next)}
                </p>
                <button onClick={() => lesson(next)}>ثبت جلسه</button>
              </>
            ) : active.length ? (
              <button onClick={() => open({ kind: 'lesson' })}>برنامه‌ریزی کلاس</button>
            ) : (
              <p>با افزودن اولین دانش‌آموز، برنامه هفتگی‌تان را بسازید.</p>
            )}
          </div>
          <img src="/classroom.webp" alt="" />
        </section>
        {pending.length > 0 && (
          <Card title="جلسات امروز در انتظار ثبت" icon={<Clock3 />}>
            {pending.map(agenda)}
          </Card>
        )}
        <div className="columns">
          <Card title="کلاس‌های پیش رو" icon={<CalendarDays />} all={() => go(2)}>
            {upcoming.length ? (
              upcoming.slice(0, 4).map(agenda)
            ) : (
              <Empty>هنوز کلاسی در برنامه نیست.</Empty>
            )}
          </Card>
          <Card title="بدهی‌های پرداخت‌نشده" icon={<Wallet />} all={() => go(3)}>
            {debts.length ? debts.slice(0, 4).map(debtRow) : <Empty>بدهی پرداخت‌نشده‌ای ندارید.</Empty>}
          </Card>
        </div>
      </>
    )
  }
  function students() {
    const list = data.students.filter(
      (s) =>
        s.archived === (page === 4) &&
        [s.name, s.phone, s.subject].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
    )
    return (
      <section className="card">
        <div className="search">
          <Search />
          <input
            placeholder="جست‌وجوی نام، شماره تماس یا مبحث"
            aria-label="جست‌وجو"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {!list.length && (
          <Empty>
            {query
              ? 'نتیجه‌ای پیدا نشد.'
              : page === 4
                ? 'بایگانی خالی است.'
                : 'هنوز دانش‌آموزی اضافه نکرده‌اید.'}
          </Empty>
        )}
        {list.map((s) => (
          <button className="row" key={s.id} onClick={() => visit(s)}>
            <Person s={s} />
            <span className="tail">
              {fa(ledger(s).held.length)} جلسه
              <ChevronLeft />
            </span>
          </button>
        ))}
      </section>
    )
  }
  function calendar() {
    const rows = schedule(data, week, addDays(week, 6))
    return (
      <section className="card">
        <div className="week">
          <button className="icon" aria-label="هفته قبل" onClick={() => setWeek(addDays(week, -7))}>
            <ChevronRight />
          </button>
          <b>
            {shortDate(week)} تا {shortDate(addDays(week, 6))}{' '}
            {new Date(addDays(week, 6)).toLocaleDateString('fa-IR', { year: 'numeric' })}
          </b>
          <button className="icon" aria-label="هفته بعد" onClick={() => setWeek(addDays(week, 7))}>
            <ChevronLeft />
          </button>
          <button className="link" onClick={() => setWeek(weekStart(date))}>
            این هفته
          </button>
        </div>
        {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((day) => {
          const entries = rows.filter((l) => l.date === day)
          return (
            <div key={day} className="calendar-day">
              <h3 className={date === day ? 'current' : ''}>{relative(day)}</h3>
              <div>
                {entries.length ? (
                  entries.map((l) => (
                    <button key={l.id} className="row" onClick={() => lesson(l)}>
                      <Person s={people.get(l.studentId)!} />
                      <span className="when">
                        {range(l)}
                        <small className={l.status === 'held' ? 'success' : ''}>
                          {statusLabel[l.status]}
                        </small>
                      </span>
                    </button>
                  ))
                ) : (
                  <small>کلاسی ندارید</small>
                )}
              </div>
            </div>
          )
        })}
      </section>
    )
  }
  function paymentRow(p: Payment) {
    const s = people.get(p.studentId)!
    const rows = ledger(s).allocated.get(p.id) ?? []
    const rest = p.amount - rows.reduce((v, r) => v + r.amount, 0)
    return (
      <button
        key={p.id}
        className="row payment"
        disabled={s.archived}
        onClick={() => open({ kind: 'payment', s, p })}
      >
        <span>
          <b>{student ? fullDate(p.date) : s.name}</b>
          {!student && <small>{fullDate(p.date)}</small>}
          {rows.map(({ lesson: l, amount }) => (
            <small key={l.id}>
              {l.status === 'planned' ? 'پیش‌پرداخت' : 'جلسه'} {shortDate(l.date)}، {fa(l.time)} ·{' '}
              {money(amount)}
            </small>
          ))}
          {rest > 0 && <small>اعتبار باقی‌مانده {money(rest)}</small>}
          {p.note && <small>{p.note}</small>}
        </span>
        <b className="success">{money(p.amount)}</b>
      </button>
    )
  }
  function tabs(labels: string[]) {
    return (
      <div className="segments tabs">
        {labels.map((v, i) => (
          <button key={v} aria-pressed={tab === i} onClick={() => setTab(i)}>
            {v}
          </button>
        ))}
      </div>
    )
  }
  function finance() {
    const payments = data.payments
      .filter((p) => !people.get(p.studentId)!.archived)
      .reverse()
      .sort((a, b) => b.date.localeCompare(a.date))
    const cards = active.filter((s) => ledger(s).credit + ledger(s).prepaid > 0)
    return (
      <section className="card">
        {tabs(['بدهی‌ها', 'پرداخت‌ها', 'اعتبارها'])}
        {tab === 0 &&
          (debts.length ? (
            <>
              <p className="summary">
                مجموع بدهی <b>{money(debts.reduce((v, s) => v + ledger(s).debt, 0))}</b>
              </p>
              {debts.map(debtRow)}
            </>
          ) : (
            <Empty>بدهی پرداخت‌نشده‌ای ندارید.</Empty>
          ))}
        {tab === 1 &&
          (payments.length ? payments.map(paymentRow) : <Empty>پرداختی ثبت نشده است.</Empty>)}
        {tab === 2 &&
          (cards.length ? (
            cards.map((s) => (
              <button className="row" key={s.id} onClick={() => visit(s)}>
                <Person s={s} />
                <b className="success">{money(ledger(s).credit + ledger(s).prepaid)}</b>
              </button>
            ))
          ) : (
            <Empty>اعتباری باقی نمانده است.</Empty>
          ))}
      </section>
    )
  }
  function details(s: Student) {
    const a = ledger(s)
    const future = planned.filter((l) => l.studentId === s.id)
    const history = [...a.lessons.filter((l) => !future.some((row) => row.id === l.id))].sort((a, b) =>
      order(b, a),
    )
    const rows = [...future.slice(0, 1), ...history, ...future.slice(1)]
    return (
      <>
        <section className="card profile">
          <div className="actions">
            {s.archived ? (
              <>
                <button className="secondary" onClick={() => open({ kind: 'restore', s })}>
                  <RotateCcw />
                  بازگردانی
                </button>
                <button className="secondary danger" onClick={() => open({ kind: 'remove', s })}>
                  <Trash2 />
                  حذف دائمی
                </button>
              </>
            ) : (
              <>
                {buttonLesson}
                {buttonPay}
                <button className="secondary" onClick={() => open({ kind: 'student', s })}>
                  <Pencil />
                  ویرایش
                </button>
                <button className="secondary" onClick={() => open({ kind: 'archive', s })}>
                  <Archive />
                  بایگانی
                </button>
              </>
            )}
          </div>
          <div className="stats">
            <span>
              جلسات برگزارشده<b>{fa(a.held.length)}</b>
            </span>
            <span>
              کل پرداختی<b>{money(a.total)}</b>
            </span>
            <span>
              بدهی<b className={a.debt ? 'debt' : ''}>{money(a.debt)}</b>
            </span>
            <span>
              اعتبار و پیش‌پرداخت<b>{money(a.credit + a.prepaid)}</b>
            </span>
          </div>
        </section>
        <section className="card">
          {tabs(['جلسات', 'پرداخت‌ها', 'مشخصات'])}
          {tab === 0 &&
            (rows.length ? (
              rows.map((l) => (
                <button className="row" key={l.id} disabled={s.archived} onClick={() => lesson(l)}>
                  <span>
                    <b>{fullDate(l.date)}</b>
                    <small>{range(l)}</small>
                    {l.topic && <small>{l.topic}</small>}
                    {l.homework && <small>تکلیف‌ {l.homework}</small>}
                  </span>
                  <span className="when">
                    {statusLabel[l.status]}
                    {l.status === 'held' && (
                      <small className={a.due(l) ? 'debt' : 'success'}>
                        {a.due(l) ? money(a.due(l)) + ' مانده' : 'تسویه شده'}
                      </small>
                    )}
                    {l.status === 'planned' && a.paid.has(l.id) && (
                      <small className="success">پیش‌پرداخت {money(a.paid.get(l.id)!)}</small>
                    )}
                  </span>
                </button>
              ))
            ) : (
              <Empty>جلسه‌ای ثبت نشده است.</Empty>
            ))}
          {tab === 1 &&
            (a.payments.length ? (
              [...a.payments].reverse().map(paymentRow)
            ) : (
              <Empty>پرداختی ثبت نشده است.</Empty>
            ))}
          {tab === 2 && (
            <div className="info">
              <span>
                سن<b>{s.age ? fa(s.age) : '—'}</b>
              </span>
              <span>
                پایه تحصیلی<b>{s.grade || '—'}</b>
              </span>
              <span>
                شماره تماس<b dir="ltr">{fa(s.phone) || '—'}</b>
              </span>
              <span>
                مبحث آموزشی<b>{s.subject}</b>
              </span>
              <span>
                شهریه هر جلسه<b>{money(s.fee)}</b>
              </span>
              {s.slots.map((t) => (
                <span key={t.day + t.time}>
                  {days[t.day]}
                  <b>{range(t)}</b>
                </span>
              ))}
            </div>
          )}
        </section>
      </>
    )
  }
  function dialog(m: Dialog) {
    function wrap(title: string, children: ReactNode) {
      return (
        <Modal title={title} busy={busy} error={error} close={close}>
          {children}
        </Modal>
      )
    }
    const s = m.s
    if (m.kind === 'student')
      return wrap(
        s ? 'ویرایش دانش‌آموز' : 'افزودن دانش‌آموز',
        <StudentForm
          student={s}
          busy={busy}
          onSave={(row) => {
            if (s && JSON.stringify(s.slots) !== JSON.stringify(row.slots) && row.start < date)
              row.start = date
            void commit(
              { ...data, students: replace(data.students, row) },
              s ? 'تغییرات ذخیره شد' : 'دانش‌آموز اضافه شد',
            )
          }}
        />,
      )
    if (!s)
      return wrap(
        'انتخاب دانش‌آموز',
        active.length ? (
          active.map((v) => (
            <button key={v.id} className="row" onClick={() => open({ ...m, s: v })}>
              <Person s={v} />
              <ChevronLeft />
            </button>
          ))
        ) : (
          <div className="stack">
            <p>ابتدا دانش‌آموز را اضافه کنید.</p>
            {buttonAdd}
          </div>
        ),
      )
    const props = { data, student: s, busy, save: commit }
    if (m.kind === 'lesson')
      return wrap(m.l ? 'ثبت و ویرایش جلسه' : 'جلسه جدید', <LessonForm {...props} lesson={m.l} />)
    if (m.kind === 'payment')
      return wrap(m.p ? 'ویرایش پرداخت' : 'ثبت پرداخت', <PaymentForm {...props} payment={m.p} />)
    const remove = m.kind === 'remove',
      archive = m.kind === 'archive'
    const title = remove ? 'حذف دائمی' : archive ? 'بایگانی دانش‌آموز' : 'بازگردانی دانش‌آموز'
    return wrap(
      title,
      <div className="stack">
        <strong>{s.name}</strong>
        <p>
          {remove
            ? 'تمام مشخصات، جلسات، پرداخت‌ها، بدهی‌ها و اعتبار این دانش‌آموز برای همیشه حذف می‌شود. این کار قابل بازگشت نیست.'
            : archive
              ? 'نام و کلاس‌های این دانش‌آموز از فهرست فعال خارج می‌شود. تمام سوابق در بایگانی باقی می‌ماند.'
              : 'پرونده و برنامه هفتگی دوباره فعال می‌شود.'}
        </p>
        <div className="pair">
          <button
            className={remove ? 'primary destructive' : 'primary'}
            disabled={busy}
            onClick={async () => {
              const updated = remove
                ? removeStudent(data, s.id)
                : { ...data, students: replace(data.students, { ...s, archived: archive }) }
              if (await save(updated)) {
                close()
                go(archive ? 1 : remove ? 4 : 1, remove || archive ? '' : s.id)
                notify(remove ? 'پرونده حذف شد' : archive ? 'پرونده بایگانی شد' : 'پرونده بازگردانی شد')
              }
            }}
          >
            {remove ? 'تأیید حذف دائمی' : title}
          </button>
          <button disabled={busy} className="secondary" onClick={close}>
            انصراف
          </button>
        </div>
      </div>,
    )
  }
  return (
    <div className="shell">
      <aside>
        <Brand />
        <nav>
          {nav.map(([title, Icon], i) => (
            <button key={title} aria-current={page === i ? 'page' : undefined} onClick={() => go(i)}>
              <Icon />
              <span>{title}</span>
            </button>
          ))}
        </nav>
        <button className="logout" disabled={busy} onClick={logout}>
          <LogOut />
          خروج از حساب
        </button>
      </aside>
      <main className="workspace">
        <header className="top">
          <div>
            {student && (
              <button className="link" onClick={() => go(page)}>
                <ArrowRight />
                {nav[page]![0]}
              </button>
            )}
            <h1>{student?.name ?? nav[page]![0]}</h1>
            <span>{student ? <bdi>{student.subject}</bdi> : fullDate(date)}</span>
          </div>
          {!student &&
            (page < 2 ? buttonAdd : page === 2 ? buttonLesson : page === 3 ? buttonPay : null)}
        </header>
        {error && !modal && <p role="alert">{error}</p>}
        {student
          ? details(student)
          : page === 0
            ? dashboard()
            : page === 2
              ? calendar()
              : page === 3
                ? finance()
                : students()}
      </main>
      {modal && dialog(modal)}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  )
}
