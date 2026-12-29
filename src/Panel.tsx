import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Archive,
  CalendarDays,
  CalendarPlus,
  CalendarCheck,
  ChevronLeft,
  Settings as SettingsIcon,
  Copy,
  ExternalLink,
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
  GraduationCap,
  ListVideo,
} from 'lucide-react'
import type { Data, Student, Lesson, Payment } from './model'
import { addDays, fa, fullDate, money, nowTime, range, relative, shortDate, today, latin } from './dates'
import { account, removeStudent, replace, schedule, slotId, statusLabel } from './domain'
import { finished, LessonHistory } from './LessonHistory'
import { DeletePayment, PaymentHistory } from './PaymentHistory'
import { slotsOn, rateOn } from './terms'
import { PendingLessons } from './PendingLessons'
import { RecoveryCenter } from './RecoveryCenter'
import { Today } from './Today'
import { receiptNumber } from './receipt-number'
import { hasNewLessonCollision } from '../server/validate.mjs'
import { duplicateLessons, previewLessonMerge } from './lesson-duplicates'
import { Calendar } from './Calendar'
import { jalaliDate } from './calendar-helpers'
import { Reports, Statement } from './Reports'
import { LearningPanel } from './LearningPanel'
import { countdown, remind } from './reminders'
import { Settings, useAutoBackup, type SecurityProps } from './Settings'
import { Brand } from './UI'
import { SyncStatus } from './Pwa'
import type { Device, Save } from './useAcademy'
const normalize = (v: string) =>
  latin(v)
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[٬,،\s\u200c-]/g, '')
import { StudentForm, priceSummary } from './StudentForm'
import { StudentAccess } from './StudentAccess'
import { CourseManager } from './CourseManager'
import { DeleteLesson, LessonForm, PaymentForm, RefundForm } from './Forms'
import { Receipt } from './Receipt'
import { Person, Card, Modal, Empty } from './UI'

const nav = [
  ['داشبورد', Home],
  ['دانش‌آموزان', Users],
  ['تقویم کلاس‌ها', CalendarDays],
  ['امور مالی', Wallet],
  ['بایگانی', Archive],
  ['دوره‌ها', ListVideo],
] as const
const views = ['', 'students', 'calendar', 'finance', '', 'courses']
const days = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه']
type Dialog =
  | { kind: 'access'; s: Student }
  | { kind: 'student'; s?: Student }
  | { kind: 'payment'; s?: Student; p?: Payment; target?: Lesson }
  | { kind: 'deletePayment'; s: Student; p: Payment }
  | { kind: 'receipt' | 'refund'; s: Student; p: Payment }
  | { kind: 'lesson'; s?: Student; l?: Lesson; day?: string; quick?: boolean }
  | { kind: 'deleteLesson'; s: Student; l: Lesson }
  | { kind: 'duplicate'; s: Student; slot: string }
  | { kind: 'archive' | 'remove' | 'restore'; s: Student }

type Props = SecurityProps & {
  revision: string
  device: Device
  data: Data
  busy: boolean
  error: string
  clear: () => void
  save: Save
  logout: () => void
}
export default function Panel({
  revision,
  device,
  data,
  busy,
  error,
  save,
  logout,
  clear,
  secure,
  twoFactor,
}: Props) {
  const [page, setPage] = useState(() => {
    const view = new URLSearchParams(location.search).get('view')
    return Math.max(0, views.indexOf(view ?? ''))
  })
  const [profile, setProfile] = useState('')
  const [query, setQuery] = useState('')
  const [settings, setSettings] = useState<boolean | 'offline' | 'vault'>(false)
  const [quick, setQuick] = useState<string>()
  const backup = useAutoBackup(data)
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK' && !document.querySelector('dialog[open]')) {
        e.preventDefault()
        setQuick('')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const [tab, setTab] = useState(0)
  const [modal, open] = useState<Dialog>()
  const [undo, setUndo] = useState<Data>()
  const [notice, notify] = useState('')
  useEffect(() => {
    setUndo(undefined)
    notify('')
  }, [device.syncEpoch])
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((t) => t + 1), 30000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(
      () => {
        notify('')
        setUndo(undefined)
      },
      undo ? 6500 : 2700,
    )
    return () => clearTimeout(t)
  }, [notice, undo])
  const active = data.students.filter((s) => !s.archived)
  const people = new Map(data.students.map((s) => [s.id, s]))
  const accounts = useMemo(() => new Map(data.students.map((s) => [s.id, account(data, s.id)])), [data])
  const ledger = (s: Student) => accounts.get(s.id)!
  const debts = active.filter((s) => ledger(s).debt).sort((a, b) => ledger(b).debt - ledger(a).debt)
  const date = today()
  const time = nowTime()
  const planned = useMemo(() => {
    let start = date
    for (const s of data.students) {
      if (!s.archived && (s.slots.length || s.schedules?.length) && s.start < start) start = s.start
    }
    const earlier = data.lessons.filter(
      (l) =>
        l.date < start &&
        l.status === 'planned' &&
        data.students.some((s) => !s.archived && s.id === l.studentId),
    )
    return [
      ...earlier.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)),
      ...schedule(data, start, addDays(date, 35)).filter((l) => l.status === 'planned'),
    ]
  }, [data, date])
  useEffect(() => {
    void remind(planned).catch(() => {})
  }, [time, planned])
  const pending = planned.filter((l) => finished(l, date, time)).reverse()
  const upcoming = planned.filter((l) => !finished(l, date, time))
  const next = upcoming[0]
  const student = people.get(profile)
  function go(index: number, id = '') {
    setUndo(undefined)
    notify('')
    setPage(index)
    setProfile(id)
    setQuery('')
    setTab(0)
    setQuick(undefined)
    clear()
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    function calendar() {
      if (!document.querySelector('dialog[open]')) go(2)
    }
    window.addEventListener('p10-calendar', calendar)
    return () => window.removeEventListener('p10-calendar', calendar)
  })
  useEffect(() => {
    const url = new URL(location.href)
    const view = views[page]
    if (view) url.searchParams.set('view', view)
    else url.searchParams.delete('view')
    history.replaceState(null, '', url)
  }, [page])
  function close() {
    open(undefined)
    clear()
  }
  async function commit(nextData: Data, msg: string, strict = false) {
    let before: Data | undefined = data
    const onRebase = (latest?: Data) => {
      before = latest
    }
    if (!(await save(nextData, { onRebase, strict }))) return false
    close()
    setUndo(before && !hasNewLessonCollision(nextData.lessons, before.lessons) ? before : undefined)
    notify(msg)
    return true
  }
  function addStudent() {
    open({ kind: 'student' })
  }
  function lesson(l: Lesson) {
    const quick = l.status === 'planned' && finished(l, date, time)
    open({ kind: 'lesson', s: people.get(l.studentId), l, quick })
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

  const [reminder, setReminder] = useState<string>()
  function openReminder(s: Student, l: Lesson | undefined, debt: number) {
    const lines = ['سلام، وقتتون بخیر.']
    if (l)
      lines.push('یادآوری کلاس ' + s.name + ' در روز ' + fullDate(l.date) + '، ساعت ' + range(l) + '.')
    if (l?.online && l.meeting) lines.push(l.meeting)
    if (debt)
      lines.push(
        'مانده شهریه جلسات برگزارشده ' +
          s.name +
          '، ' +
          money(debt) +
          ' است. ممنون می‌شم برای تسویه اقدام کنید.',
      )
    if (!debt && !l) lines.push('حساب کلاس‌های ' + s.name + ' تا امروز تسویه شده است.')
    lines.push('با سپاس، P10 Academy')
    setReminder(lines.join('\n'))
  }
  function debtRow(s: Student) {
    const a = ledger(s)
    return (
      <button key={s.id} className="row balance-row" onClick={() => visit(s)}>
        <Person
          s={s}
          sub={
            page === 3
              ? fa(a.held.filter((l) => a.due(l) > 0).length) +
                ' جلسه · از ' +
                shortDate(a.held.find((l) => a.due(l) > 0)!.date)
              : undefined
          }
        />
        <b className="debt">{money(a.debt)}</b>
      </button>
    )
  }
  function agenda(l: Lesson) {
    const ready = finished(l, date, time)
    return (
      <button key={l.id} className="row" onClick={() => lesson(l)}>
        <Person
          s={people.get(l.studentId)!}
          sub={ready ? (l.date === date ? 'امروز' : fullDate(l.date)) + ' · ' + range(l) : undefined}
        />
        {ready ? (
          <span className="lesson-ready">
            <CalendarCheck />
            ثبت نتیجه
          </span>
        ) : (
          <span className="when">
            {relative(l.date)}
            <small>{range(l)}</small>
          </span>
        )}
      </button>
    )
  }
  function dashboard() {
    const count = Number(localStorage.getItem('p10-rows')) || 4
    const birthdays = active.filter((s) => s.birthday && shortDate(s.birthday) === shortDate(date))
    const s = next && people.get(next.studentId)
    return (
      <>
        <section className={next && s ? 'hero hero-session' : 'hero'}>
          <div>
            <strong>
              <Clock3 />
              {next ? countdown(next) : 'برنامه کلاس‌ها'}
            </strong>
            <h2>{s?.name ?? (active.length ? 'کلاس نزدیکی ندارید' : 'به آکادمی خوش آمدید')}</h2>
            {next && s ? (
              <>
                <p>
                  <bdi>{s.subject}</bdi>
                  <span>
                    {relative(next.date)}، ساعت <bdi>{range(next)}</bdi>
                  </span>
                </p>
                <div className="hero-controls">
                  <button onClick={() => lesson(next)}>ثبت جلسه</button>
                  {next.online && next.meeting && (
                    <a href={next.meeting} target="_blank" rel="noopener noreferrer">
                      ورود به کلاس <ExternalLink />
                    </a>
                  )}
                </div>
              </>
            ) : active.length ? (
              <button onClick={() => open({ kind: 'lesson' })}>برنامه‌ریزی کلاس</button>
            ) : (
              <p>با افزودن اولین دانش‌آموز، برنامه هفتگی‌تان را بسازید.</p>
            )}
          </div>
          <img src="/classroom.webp" alt="" />
        </section>
        <Today
          data={data}
          accounts={accounts}
          date={date}
          time={time}
          planned={planned}
          people={people}
          debts={debts}
          busy={busy}
          edit={lesson}
          pay={(s, p) => open({ kind: 'payment', s, p })}
          complete={(l) =>
            commit(
              {
                ...data,
                lessons: data.lessons.map((row) =>
                  row.id === l.id ? { ...row, completed: true } : row,
                ),
              },
              'تکلیف انجام شد',
            )
          }
        />
        {birthdays.length > 0 && (
          <div className="birthday">امروز تولد {birthdays.map((s) => s.name).join(' و ')} است.</div>
        )}
        {pending.length > 0 && (
          <Card title="در انتظار ثبت نتیجه" icon={<CalendarCheck />}>
            <PendingLessons lessons={pending} people={people} date={date} count={count} row={agenda} />
          </Card>
        )}
        <div className="columns">
          <Card title="کلاس‌های پیش رو" icon={<CalendarDays />} all={() => go(2)}>
            {upcoming.length ? (
              upcoming.slice(0, count).map(agenda)
            ) : (
              <Empty>هنوز کلاسی در برنامه نیست.</Empty>
            )}
          </Card>
          <Card title="بدهی‌های پرداخت‌نشده" icon={<Wallet />} all={() => go(3)}>
            {debts.length ? (
              debts.slice(0, count).map(debtRow)
            ) : (
              <Empty>بدهی پرداخت‌نشده‌ای ندارید.</Empty>
            )}
          </Card>
        </div>
      </>
    )
  }
  function students() {
    const list = data.students.filter(
      (s) =>
        s.archived === (page === 4) &&
        normalize([s.name, s.phone, s.subject, s.guardian, s.guardianPhone].join(' ')).includes(
          normalize(query),
        ),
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
  function paymentHistory(payments: Payment[]) {
    return (
      <PaymentHistory
        key={student?.id ?? 'finance'}
        payments={payments}
        people={people}
        accounts={accounts}
        profile={student}
        pay={(target) => open({ kind: 'payment', s: student, target })}
        edit={(p) => open({ kind: 'payment', s: people.get(p.studentId), p })}
        receipt={(p) => open({ kind: 'receipt', s: people.get(p.studentId)!, p })}
        remove={(p) => open({ kind: 'deletePayment', s: people.get(p.studentId)!, p })}
      />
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
        {tabs(['بدهی‌ها', 'پرداخت‌ها', 'اعتبارها', 'گزارش‌ها'])}
        {tab === 3 && <Reports data={data} />}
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
        {tab === 1 && paymentHistory(payments)}
        {tab === 2 &&
          (cards.length ? (
            cards.map((s) => (
              <button className="row balance-row" key={s.id} onClick={() => visit(s)}>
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
    const duplicates = !s.archived && tab === 0 ? duplicateLessons(a.lessons) : []
    const birth = s.birthday && jalaliDate(s.birthday)
    const current = jalaliDate(date)
    const age = birth
      ? current.jy - birth.jy - Number(current.jm * 100 + current.jd < birth.jm * 100 + birth.jd)
      : s.age
    const studentPlan = planned.filter((l) => l.studentId === s.id)
    const pack = a.bill.currentPackage(s, date)
    const removeLesson = (l: Lesson) => open({ kind: 'deleteLesson', s, l })
    return (
      <>
        <section className="card profile">
          <div className={s.archived ? 'actions archived-actions' : 'actions'}>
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
                <button className="secondary" onClick={() => open({ kind: 'access', s })}>
                  <GraduationCap />
                  پنل دانش‌آموز
                </button>
                <button className="secondary" onClick={() => open({ kind: 'archive', s })}>
                  <Archive />
                  بایگانی
                </button>
              </>
            )}
            <Statement data={data} s={s} />
            {!s.archived && (
              <button
                className="secondary"
                onClick={() =>
                  openReminder(
                    s,
                    studentPlan.find((l) => !finished(l, date, time)),
                    a.debt,
                  )
                }
              >
                <Copy />
                متن یادآوری
              </button>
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
          {pack && (
            <div className="pack-summary">
              <span>
                بستهٔ {fa(pack.sequence)} · {fa(pack.used)} از {fa(pack.size)} جلسه
              </span>
              <progress aria-label="جلسات استفاده‌شده" value={pack.used} max={pack.size} />
              <b>
                {pack.left
                  ? fa(pack.left) + ' جلسه باقی‌مانده'
                  : 'بسته تمام شد؛ جلسهٔ بعد شروع بستهٔ جدید است'}
              </b>
            </div>
          )}
        </section>
        <section className="card">
          {tabs(['جلسات', 'پرداخت‌ها', 'آموزش', 'مشخصات'])}
          {duplicates.map(
            ([first, ...others]) =>
              first && (
                <div className="warning duplicate-lesson" key={first.id}>
                  <span>
                    برای {fullDate(first.date)} ساعت {fa(first.time)}، {fa(others.length + 1)} جلسه ثبت
                    شده است.
                  </span>
                  <button
                    type="button"
                    className="link"
                    onClick={() => open({ kind: 'duplicate', s, slot: slotId(first) })}
                  >
                    بررسی جلسه تکراری
                  </button>
                </div>
              ),
          )}
          {tab === 2 && (
            <LearningPanel
              s={s}
              held={a.held}
              edit={lesson}
              busy={busy}
              clear={clear}
              error={error}
              onSave={async (v) => {
                setUndo(undefined)
                const ok = await save({ ...data, students: replace(data.students, v) })
                if (ok) notify('مسیر ذخیره شد')
                return ok
              }}
            />
          )}
          {tab === 0 && (
            <LessonHistory
              key={s.id}
              student={s}
              ledger={a}
              date={date}
              time={time}
              planned={studentPlan}
              edit={lesson}
              remove={removeLesson}
              pay={(target) => open({ kind: 'payment', s, target })}
            />
          )}
          {tab === 1 && paymentHistory([...a.payments].reverse())}
          {tab === 3 && (
            <div className="info">
              <span>
                شروع آموزش<b>{fullDate(s.joined ?? s.start)}</b>
              </span>
              {s.guardian && (
                <span>
                  نام ولی<b>{s.guardian}</b>
                </span>
              )}
              {s.guardianPhone && (
                <span>
                  شماره تماس ولی<b dir="ltr">{fa(s.guardianPhone)}</b>
                </span>
              )}
              <span>
                نوع کلاس<b>{s.online ? 'آنلاین' : 'حضوری'}</b>
              </span>
              {s.online && s.meeting && (
                <a className="link" href={s.meeting} target="_blank" rel="noopener noreferrer">
                  لینک کلاس <ExternalLink />
                </a>
              )}
              <span>
                سن<b>{age != null ? fa(age) : '—'}</b>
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
                تعرفهٔ فعلی<b>{priceSummary(rateOn(s, date))}</b>
              </span>
              {s.birthday && (
                <span>
                  تاریخ تولد<b>{fullDate(s.birthday)}</b>
                </span>
              )}
              {s.rates && (
                <details className="more-fields">
                  <summary>تاریخچه شهریه</summary>
                  {s.rates.map((r, i) => (
                    <span key={i}>
                      {fullDate(r.date)}
                      <b>{priceSummary(r)}</b>
                    </span>
                  ))}
                </details>
              )}
              {slotsOn(s, date).map((t) => (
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
    if (m.kind === 'access') {
      if (device.fault || device.copy?.pending || busy)
        return wrap(
          'پنل دانش‌آموز',
          <p>برای مدیریت دسترسی، ابتدا به اینترنت وصل شوید و تغییرات را همگام کنید.</p>,
        )
      return <StudentAccess student={m.s} revision={revision} close={close} />
    }
    if (m.kind === 'student')
      return wrap(
        s ? 'ویرایش دانش‌آموز' : 'افزودن دانش‌آموز',
        <StudentForm
          student={s}
          busy={busy}
          onSave={(row) => {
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
    if (m.kind === 'duplicate') {
      const { rows, merged, updated, error: reason } = previewLessonMerge(data, m.slot)
      const before = ledger(s)
      const after = updated && account(updated, s.id)
      return wrap(
        'بررسی جلسه تکراری',
        <div className="stack">
          {rows[0] && (
            <strong>
              {s.name} · {fullDate(rows[0].date)}
            </strong>
          )}
          {rows.map((row) => (
            <button
              type="button"
              className="row"
              key={row.id}
              disabled={busy}
              onClick={() => lesson(row)}
            >
              <span>
                <b>
                  {range(row)} · {statusLabel[row.status]}
                </b>
                <small>
                  شهریه {money(row.fee)} · پرداختی {money(before.paid.get(row.id) ?? 0)}
                </small>
                {row.topic && <small>مبحث · {row.topic}</small>}
                {row.homework && <small>تکلیف · {row.homework}</small>}
              </span>
              <Pencil aria-label="ویرایش" />
            </button>
          ))}
          {reason && <p className="warning">{reason}</p>}
          {updated && merged && after && (
            <>
              <p>
                اگر این ردیف‌ها مربوط به یک کلاس‌اند، با تأیید شما یک جلسه با وضعیت «
                {statusLabel[merged.status]}» می‌ماند. مبحث، تکلیف و همهٔ پرداخت‌ها حفظ می‌شوند.
              </p>
              <div className="warning">
                <b>نتیجهٔ ادغام در پرونده</b>
                <p>
                  جلسات برگزارشده از {fa(before.held.length)} به {fa(after.held.length)}
                </p>
                <p>
                  بدهی از {money(before.debt)} به {money(after.debt)}
                </p>
                <p>
                  اعتبار و پیش‌پرداخت از {money(before.credit + before.prepaid)} به{' '}
                  {money(after.credit + after.prepaid)}
                </p>
                <p>کل پرداختی بدون تغییر · {money(after.total)}</p>
              </div>
              <small>
                ادغام قابل بازگردانی نیست. اگر دو کلاس جدا بودند، روی ردیف مربوط بزنید و زمانش را اصلاح
                کنید.
              </small>
              <button
                className="primary"
                disabled={busy}
                onClick={async () => {
                  if (await save(updated, { strict: true })) {
                    setUndo(undefined)
                    close()
                    notify('جلسه‌ها ادغام شدند و مانده‌حساب به‌روز شد')
                  }
                }}
              >
                تأیید ادغام
              </button>
            </>
          )}
          <button type="button" className="secondary" disabled={busy} onClick={close}>
            انصراف
          </button>
        </div>,
      )
    }
    if (m.kind === 'deleteLesson')
      return wrap(
        'حذف جلسه',
        <DeleteLesson
          {...props}
          lesson={m.l}
          cancel={close}
          save={(updated, message) => commit(updated, message, true)}
        />,
      )
    if (m.kind === 'lesson')
      return wrap(
        m.quick ? 'ثبت نتیجه کلاس' : m.l ? 'ثبت و ویرایش جلسه' : 'جلسه جدید',
        <LessonForm
          key={m.l?.id}
          {...props}
          lesson={m.l}
          day={m.day}
          edit={lesson}
          quick={m.quick}
          remove={(l) => open({ kind: 'deleteLesson', s, l })}
        />,
      )
    if (m.kind === 'receipt')
      return <Receipt payment={m.p} student={s} ledger={ledger(s)} close={close} />
    if (m.kind === 'refund' || (m.kind === 'payment' && m.p?.refundOf)) {
      const editing = m.kind === 'payment' ? m.p : undefined
      const original = editing ? data.payments.find((p) => p.id === editing.refundOf) : m.p
      if (!original) return wrap('بازپرداخت', <p>رسید اصلی پیدا نشد.</p>)
      return wrap(
        editing ? 'ویرایش بازپرداخت' : 'ثبت بازپرداخت',
        <RefundForm
          {...props}
          original={original}
          editing={editing}
          remove={(p) => open({ kind: 'deletePayment', s, p })}
        />,
      )
    }
    if (m.kind === 'deletePayment')
      return wrap(
        m.p.refundOf ? 'حذف بازپرداخت' : 'حذف پرداخت',
        <DeletePayment
          {...props}
          payment={m.p}
          cancel={close}
          save={(next) => commit(next, m.p.refundOf ? 'بازپرداخت حذف شد' : 'پرداخت حذف شد', true)}
        />,
      )
    if (m.kind === 'payment')
      return wrap(
        m.target ? 'پرداخت این جلسه' : m.p ? 'ویرایش پرداخت' : 'ثبت پرداخت',
        <PaymentForm
          {...props}
          payment={m.p}
          forLesson={m.target}
          refund={(p) => open({ kind: 'refund', s, p })}
          remove={(p) => open({ kind: 'deletePayment', s, p })}
        />,
      )
    const remove = m.kind === 'remove',
      archive = m.kind === 'archive'
    const title = remove ? 'حذف دائمی' : archive ? 'بایگانی دانش‌آموز' : 'بازگردانی دانش‌آموز'
    return wrap(
      title,
      <div className="stack">
        <strong>{s.name}</strong>
        <p>
          {remove
            ? 'تمام مشخصات، جلسات، پرداخت‌ها، بدهی‌ها، اعتبار و پیشرفت دوره‌های این دانش‌آموز برای همیشه حذف می‌شود. این کار قابل بازگشت نیست. فایل‌های پشتیبان قبلی روی دستگاه تغییری نمی‌کنند.'
            : archive
              ? 'پرونده و سوابق حفظ می‌شوند. کلاس‌ها از برنامه پنهان و دسترسی به پنل و دوره‌ها پس از همگام‌سازی لغو می‌شود.'
              : 'پرونده و برنامهٔ هفتگی دوباره فعال می‌شود. برای ورود دانش‌آموز کد جدید صادر کنید و دوره‌های او را دوباره انتخاب کنید.'}
        </p>
        <div className="pair">
          <button
            className={remove ? 'primary destructive' : 'primary'}
            disabled={busy}
            onClick={async () => {
              const updated = remove
                ? removeStudent(data, s.id)
                : { ...data, students: replace(data.students, { ...s, archived: archive }) }
              if (await save(updated, { strict: true })) {
                setUndo(undefined)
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
            <button
              key={title}
              aria-label={title}
              aria-current={page === i ? 'page' : undefined}
              onClick={() => go(i)}
            >
              <Icon />
              <span>
                {i === 2 ? (
                  <>
                    تقویم<span className="nav-full"> کلاس‌ها</span>
                  </>
                ) : (
                  title
                )}
              </span>
            </button>
          ))}
        </nav>
        <div className="tools">
          <button title="جست‌وجو (Ctrl + K)" aria-label="جست‌وجوی سریع" onClick={() => setQuick('')}>
            <Search />
            <span>جست‌وجو</span>
            <kbd dir="ltr">Ctrl K</kbd>
          </button>
          <button onClick={() => setSettings(true)} aria-label="تنظیمات">
            <SettingsIcon />
            <span>تنظیمات</span>
          </button>
        </div>
        <button
          className="logout"
          disabled={busy}
          onClick={logout}
          aria-label={
            device.copy && (device.disconnected || device.copy.pending) ? 'قفل برنامه' : 'خروج از حساب'
          }
        >
          <LogOut />
          {device.copy && (device.disconnected || device.copy.pending) ? 'قفل برنامه' : 'خروج از حساب'}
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
            <h1>{student?.name ?? (page === 5 ? 'دوره‌های ضبط‌شده' : nav[page]![0])}</h1>
            <span>{student ? <bdi>{student.subject}</bdi> : fullDate(date)}</span>
          </div>
          {!student &&
            (page < 2 ? buttonAdd : page === 2 ? buttonLesson : page === 3 ? buttonPay : null)}
        </header>
        <SyncStatus device={device} details={() => setSettings('offline')} />
        {error && !modal && !settings && <p role="alert">{error}</p>}
        {backup.warning && <p role="alert">{backup.warning}</p>}
        {student ? (
          details(student)
        ) : page === 0 ? (
          dashboard()
        ) : page === 2 ? (
          <Calendar
            data={data}
            onLesson={lesson}
            onNew={(day) => open({ kind: 'lesson', day })}
            save={commit}
            error={error}
            clear={clear}
            busy={busy}
          />
        ) : page === 3 ? (
          finance()
        ) : page === 5 ? (
          <CourseManager
            data={data}
            disabled={!!(device.fault || device.disconnected || device.copy?.pending || busy)}
          />
        ) : (
          students()
        )}
      </main>
      {settings === 'vault' ? (
        <RecoveryCenter
          key={revision}
          data={data}
          revision={revision}
          busy={busy}
          error={error}
          blocked={!!(device.disconnected || device.fault || device.copy?.pending)}
          back={() => {
            clear()
            setSettings(true)
          }}
          close={() => {
            clear()
            setSettings(false)
          }}
          save={async (next) => {
            if (await commit(next, 'بازیابی انجام شد', true)) setSettings(false)
          }}
        />
      ) : (
        settings && (
          <Settings
            recovery={() => {
              clear()
              setSettings('vault')
            }}
            device={device}
            startOffline={settings === 'offline'}
            data={data}
            secure={secure}
            twoFactor={twoFactor}
            error={error}
            clear={clear}
            busy={busy}
            close={() => {
              clear()
              setSettings(false)
            }}
            auto={backup.auto}
            setAuto={backup.setAuto}
            success={(msg, restored) => {
              setUndo(undefined)
              setSettings(false)
              if (restored) go(0)
              notify(msg)
            }}
          />
        )
      )}
      {quick !== undefined && (
        <Modal title="جست‌وجوی سریع" error="" busy={false} close={() => setQuick(undefined)}>
          <input
            aria-label="جست‌وجوی سریع"
            placeholder="نام، تاریخ، مبحث، تکلیف، مبلغ یا شمارهٔ رسید"
            autoFocus
            data-search="true"
            value={quick}
            onChange={(e) => setQuick(e.target.value)}
          />
          {data.students
            .filter((s) =>
              normalize([s.name, s.phone, s.subject, s.guardian, s.guardianPhone].join(' ')).includes(
                normalize(quick),
              ),
            )
            .slice(0, 8)
            .map((s) => (
              <button className="row" key={s.id} onClick={() => visit(s)}>
                <Person s={s} />
                {s.archived && <small>بایگانی</small>}
                <ChevronLeft />
              </button>
            ))}
          {normalize(quick) &&
            data.lessons
              .filter((l) =>
                normalize(
                  [
                    l.topic,
                    l.homework,
                    l.date,
                    fullDate(l.date),
                    l.time,
                    people.get(l.studentId)?.name,
                  ].join(' '),
                ).includes(normalize(quick)),
              )
              .slice(-6)
              .reverse()
              .map((l) => {
                const s = people.get(l.studentId)!
                return (
                  <button
                    className="row"
                    key={l.id}
                    onClick={() => {
                      setQuick(undefined)
                      if (s.archived) visit(s)
                      else lesson(l)
                    }}
                  >
                    <Person s={s} sub={'جلسه · ' + fullDate(l.date) + ' · ' + fa(l.time)} />
                    <small>{(l.topic || l.homework).slice(0, 40)}</small>
                  </button>
                )
              })}
          {normalize(quick) &&
            data.payments
              .slice()
              .reverse()
              .filter((p) =>
                normalize(
                  [
                    people.get(p.studentId)?.name,
                    p.amount,
                    p.note,
                    p.reference,
                    p.date,
                    fullDate(p.date),
                    receiptNumber(p.id),
                  ].join(' '),
                ).includes(normalize(quick)),
              )
              .slice(0, 8)
              .map((p) => {
                const s = people.get(p.studentId)!
                return (
                  <button
                    className="row balance-row"
                    key={p.id}
                    onClick={() => {
                      setQuick(undefined)
                      if (s.archived) visit(s)
                      else open({ kind: 'payment', s, p })
                    }}
                  >
                    <Person s={s} sub={(p.refundOf ? 'بازپرداخت · ' : 'پرداخت · ') + fullDate(p.date)} />
                    <b>{money(p.amount)}</b>
                  </button>
                )
              })}
          <small className="no-results">نتیجه‌ای پیدا نشد.</small>
        </Modal>
      )}
      {reminder !== undefined && (
        <Modal title="متن یادآوری" error="" busy={false} close={() => setReminder(undefined)}>
          <div className="stack">
            <textarea
              aria-label="متن یادآوری"
              value={reminder}
              rows={7}
              onChange={(e) => setReminder(e.target.value)}
            />
            <button
              className="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(reminder)
                  setReminder(undefined)
                  setUndo(undefined)
                  notify('متن کپی شد')
                } catch {
                  ;(document.querySelector('dialog textarea') as HTMLTextAreaElement)?.select()
                }
              }}
            >
              <Copy />
              کپی متن
            </button>
          </div>
        </Modal>
      )}
      {modal && dialog(modal)}
      {notice && (
        <div className="toast" role="status">
          {notice}
          {undo && !modal && !settings && quick === undefined && reminder === undefined && (
            <button
              disabled={busy}
              onClick={async () => {
                if (await save(undo, { strict: true })) {
                  setUndo(undefined)
                  notify('تغییر برگردانده شد')
                }
              }}
            >
              <RotateCcw />
              بازگردانی
            </button>
          )}
        </div>
      )}
    </div>
  )
}
