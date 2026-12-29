import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  Circle,
  CircleDashed,
  ClipboardList,
  Clock3,
  Eye,
  EyeOff,
  GraduationCap,
  Home,
  KeyRound,
  Layers,
  LogOut,
  Moon,
  PlaySquare,
  RefreshCw,
  Sun,
  Video,
  Wallet,
} from 'lucide-react'
import { useStudent } from './portal-session'
import { StudentCourses } from './StudentCourses'
import { usePwa, setTheme, applyUpdate } from './install'
import { Brand, Empty, Modal } from './UI'
import { addDays, fa, fullDate, money, nowTime, range, shortDate, today, until } from './dates'
import { account, schedule, statusLabel } from './domain'
import type { Data, Lesson } from './model'
import { calendarFile } from './calendar-export'
import laptop from './student-laptop.webp'
import './portal.css'

const tabs = [
  ['خانه', Home],
  ['کلاس‌ها', CalendarDays],
  ['تکالیف', ClipboardList],
  ['پیشرفت', Layers],
  ['مالی', Wallet],
  ['دوره‌ها', PlaySquare],
] as const
const filters = ['پیش رو', 'گذشته', 'لغو و غیبت']
const workFilters = ['همه', 'در انتظار', 'انجام شده']
const dayNumber = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', timeZone: 'UTC' })
const monthName = new Intl.DateTimeFormat('fa-IR', { month: 'long', timeZone: 'UTC' })

function download(lesson: Lesson, subject: string) {
  const calendar = calendarFile([lesson], new Map([[lesson.studentId, subject]]))
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=utf-8' }))
  a.download = 'P10-' + lesson.date + '.ics'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

function future(l: Lesson, date: string, time: string) {
  const end = until(l.time, l.minutes)
  return (
    l.status === 'planned' && (l.date > date || (l.date === date && (end === '00:00' || end > time)))
  )
}

function Room({ lesson }: { lesson: Lesson }) {
  if (!lesson.online || !lesson.meeting || !/^https:\/\//i.test(lesson.meeting.trim())) return null
  return (
    <a href={lesson.meeting} className="sp-cta" target="_blank" rel="noopener noreferrer">
      <Video /> ورود به کلاس
    </a>
  )
}

function Theme() {
  const [dark, toggle] = useState(document.documentElement.dataset.theme === 'dark')
  return (
    <button
      className="sp-theme"
      aria-label={dark ? 'حالت روشن' : 'حالت تاریک'}
      onClick={() => {
        const next = dark ? 'light' : 'dark'
        toggle(!dark)
        setTheme(next)
        localStorage.setItem('p10-theme', next)
      }}
    >
      <span className="sp-switch" aria-hidden>
        {dark ? <Moon /> : <Sun />}
        <i />
      </span>
    </button>
  )
}

export default function StudentPortal() {
  const { data, busy, unavailable, error, run } = useStudent()
  const [show, setShow] = useState(false)
  if (data === undefined)
    return (
      <main className="center">
        <Brand />
      </main>
    )
  if (data)
    return (
      <Dashboard
        key={data.students[0]!.id}
        data={data}
        busy={busy}
        logout={() => void run('studentLogout')}
        refresh={() => void run('studentSession')}
      />
    )
  return (
    <main className="center sp-gate">
      <article className="login">
        <div className="art">
          <img src={laptop} alt="" />
        </div>
        <div className="sign-in stack">
          <Brand />
          <h1>پنل دانش‌آموز</h1>
          {unavailable ? (
            <div className="stack">
              <p role="alert">{error}</p>
              <button className="primary" disabled={busy} onClick={() => void run('studentSession')}>
                <RefreshCw /> تلاش دوباره
              </button>
              <button className="link" disabled={busy} onClick={() => void run('studentLogout')}>
                <LogOut /> خروج از حساب دانش‌آموز
              </button>
            </div>
          ) : (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                if (busy) return
                const code = String(new FormData(e.currentTarget).get('studentCode') ?? '')
                setShow(false)
                void run('studentLogin', code)
              }}
            >
              <p className="muted">برای دیدن برنامه و تکالیفت، کدی را که از مدرس گرفتی وارد کن.</p>
              <div>
                <label htmlFor="student-code">کد ورود دانش‌آموز</label>
                <div className="password">
                  <KeyRound />
                  <input
                    id="student-code"
                    name="studentCode"
                    dir="ltr"
                    required
                    maxLength={80}
                    autoComplete="off"
                    spellCheck={false}
                    autoCapitalize="characters"
                    type={show ? 'text' : 'password'}
                    readOnly={busy}
                  />
                  <button
                    type="button"
                    className="icon"
                    onClick={() => setShow(!show)}
                    aria-label={show ? 'پنهان کردن کد' : 'نمایش کد'}
                  >
                    {show ? <EyeOff /> : <Eye />}
                  </button>
                </div>
              </div>
              {error && <p role="alert">{error}</p>}
              <button className="primary" disabled={busy}>
                {busy ? 'در حال ورود…' : 'ورود'} <ArrowLeft />
              </button>
              <small>اگر کدت را گم کردی، از مدرس کد جدید بگیر.</small>
            </form>
          )}
          <a href="/?view=teacher" className="link student-entry">
            <ArrowRight /> ورود مدرس
          </a>
          <a className="link" href="/#top">
            <Home /> صفحهٔ اصلی آکادمی
          </a>
        </div>
      </article>
    </main>
  )
}

function Filters({
  items,
  active,
  select,
}: {
  items: string[]
  active: number
  select: (n: number) => void
}) {
  return (
    <div className="sp-filters">
      {items.map((label, i) => (
        <button key={label} aria-pressed={active === i} onClick={() => select(i)}>
          {label}
        </button>
      ))}
    </div>
  )
}

function Card({
  title,
  icon,
  children,
  more,
}: {
  title: string
  icon: ReactNode
  children: ReactNode
  more?: () => void
}) {
  return (
    <section className="sp-card">
      <header>
        <h2>
          {icon}
          {title}
        </h2>
        {more && (
          <button className="link" onClick={more}>
            همه <ChevronLeft />
          </button>
        )}
      </header>
      {children}
    </section>
  )
}

function WorkStatus({ done }: { done?: boolean }) {
  return (
    <span className={done ? 'sp-tag sp-done' : 'sp-tag'}>
      {done ? <Check /> : <CircleDashed />}
      {done ? 'انجام شده' : 'در انتظار'}
    </span>
  )
}

function Dashboard({
  data,
  busy,
  logout,
  refresh,
}: {
  data: Data & { courseKey?: string }
  busy: boolean
  logout: () => void
  refresh: () => void
}) {
  const student = data.students[0]!
  const [page, setPage] = useState(0)
  const [courseRefresh, setCourseRefresh] = useState(0)
  const [filter, setFilter] = useState(0)
  const [limit, setLimit] = useState(12)
  const [selection, setSelection] = useState<string>()
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((t) => t + 1), 30000)
    return () => clearInterval(timer)
  }, [])
  const date = today(),
    time = nowTime()
  const end = addDays(date, 55)
  const ledger = account(data, student.id)
  const pack = ledger.bill.currentPackage(student, date)
  const upcoming = [...schedule(data, date, end), ...ledger.lessons.filter((l) => l.date > end)].filter(
    (l) => future(l, date, time),
  )
  const next = upcoming[0]
  const ongoing = next && next.date === date && next.time <= time
  const history = ledger.lessons
    .filter((l) => l.status === 'held' || (l.status === 'planned' && !future(l, date, time)))
    .reverse()
  const missed = ledger.lessons
    .filter((l) => l.status === 'cancelled' || l.status === 'absent')
    .reverse()
  const list = [upcoming, history, missed]
  const work = ledger.held
    .filter((l) => l.homework.trim())
    .reverse()
    .sort((a, b) => Number(!!a.completed) - Number(!!b.completed))
  const course = student.learning
  const topics = course?.topics ?? []
  const done = topics.filter((t) => t.state === 'done').length
  const percent = topics.length ? Math.round((done / topics.length) * 100) : 0
  const current = topics.find((t) => t.state === 'current')
  const detail = selection ? [...upcoming, ...ledger.lessons].find((l) => l.id === selection) : undefined
  const { waiting, applying } = usePwa()

  function change(n: number) {
    setPage(n)
    setFilter(0)
    setLimit(12)
    setSelection(undefined)
    window.scrollTo(0, 0)
  }
  function choose(i: number) {
    setLimit(12)
    setFilter(i)
  }
  function rows<T>(items: T[], render: (item: T) => ReactNode, empty: string, count?: number) {
    if (!items.length) return <Empty>{empty}</Empty>
    return (
      <>
        {items.slice(0, count ?? limit).map(render)}
        {!count && items.length > limit && (
          <button className="link sp-more" onClick={() => setLimit(limit + 12)}>
            نمایش بیشتر
          </button>
        )}
      </>
    )
  }
  function lessonRow(l: Lesson) {
    const d = new Date(l.date)
    const title = l.topic || student.subject
    return (
      <button className="sp-row sp-lesson" key={l.id} onClick={() => setSelection(l.id)}>
        <span className="sp-date">
          <b>{dayNumber.format(d)}</b>
          {monthName.format(d)}
        </span>
        <span className="sp-text">
          <strong dir="auto">{title}</strong>
          <small>
            {fullDate(l.date).split(' ')[0]} · <bdi>{range(l)}</bdi> ·{' '}
            {l.status === 'planned' ? (l.online ? 'آنلاین' : 'حضوری') : statusLabel[l.status]}
          </small>
        </span>
        <ChevronLeft />
      </button>
    )
  }
  function taskRow(l: Lesson) {
    return (
      <button className="sp-row" key={l.id} onClick={() => setSelection(l.id)}>
        <span className="sp-text">
          <strong dir="auto">{l.homework}</strong>
          <small>
            {shortDate(l.date)}
            {l.topic && (
              <>
                {' '}
                · <bdi>{l.topic}</bdi>
              </>
            )}
          </small>
        </span>
        <WorkStatus done={l.completed} />
        <ChevronLeft />
      </button>
    )
  }
  function progress() {
    return topics.length ? (
      <>
        <div className="sp-progress">
          <progress value={done} max={topics.length} aria-label="درصد پیشرفت" />
          <b>{fa(percent)}٪</b>
        </div>
        <small>
          {fa(done)} از {fa(topics.length)} مبحث تکمیل شده
          {current && (
            <>
              {' '}
              · در حال یادگیری <bdi>{current.title}</bdi>
            </>
          )}
        </small>
      </>
    ) : (
      <small>
        {course?.level ? 'سطح ' + course.level + ' · ' : ''}
        {fa(ledger.held.length)} جلسه برگزار شده
      </small>
    )
  }

  function home() {
    return (
      <>
        <section className="sp-banner">
          <div>
            <h2>
              <PlaySquare />
              {ongoing ? 'کلاس در حال برگزاری' : next ? 'کلاس بعدی' : 'دورهٔ من'}
            </h2>
            <h3 dir="auto" className={student.subject.length > 30 ? 'sp-long' : undefined}>
              {student.subject}
            </h3>
            {next ? (
              <>
                <div className="sp-time">
                  <span>
                    <CalendarDays />
                    {fullDate(next.date)}
                  </span>
                  <span>
                    <Clock3 />
                    <bdi>{range(next)}</bdi>
                  </span>
                </div>
                {next.online && next.meeting ? (
                  <Room lesson={next} />
                ) : (
                  <button className="sp-cta" onClick={() => setSelection(next.id)}>
                    جزئیات کلاس <ChevronLeft />
                  </button>
                )}
              </>
            ) : (
              <>
                <p>هنوز کلاسی برای روزهای آینده ثبت نشده.</p>
                <button className="sp-cta" onClick={() => change(3)}>
                  <Layers /> مسیر یادگیری
                </button>
              </>
            )}
          </div>
          <img src={laptop} alt="" />
        </section>
        <div className="sp-grid">
          <Card title="برنامه کلاس‌ها" icon={<CalendarDays />} more={() => change(1)}>
            {rows(upcoming, lessonRow, 'کلاس جدیدی در برنامه نیست.', 3)}
          </Card>
          <div className="sp-stack">
            <Card title="تکالیف من" icon={<ClipboardList />} more={() => change(2)}>
              {rows(work, taskRow, 'تکلیفی ثبت نشده است.', 2)}
            </Card>
            <button className="sp-card sp-path" onClick={() => change(3)}>
              <strong>
                <Layers />
                مسیر یادگیری
                <ChevronLeft />
              </strong>
              {progress()}
            </button>
          </div>
        </div>
      </>
    )
  }
  function learning() {
    const mins = ledger.held.reduce((n, l) => n + l.minutes, 0)
    return (
      <div className="sp-grid">
        <Card title="مسیر یادگیری" icon={<Layers />}>
          <div className="sp-intro">
            <strong>
              <bdi>{student.subject}</bdi>
              {course?.level && <> · {course.level}</>}
            </strong>
            {progress()}
          </div>
          {topics.map((topic, i) => (
            <div className="sp-row sp-topic" key={topic.id}>
              <span className="sp-number">{fa(i + 1)}</span>
              <span className="sp-text">
                <bdi>{topic.title}</bdi>
              </span>
              {topic.state === 'done' ? (
                <span className="sp-tag sp-done">
                  <CheckCircle2 />
                  تکمیل شده
                </span>
              ) : topic.state === 'current' ? (
                <span className="sp-tag">
                  <CircleDashed />
                  در حال یادگیری
                </span>
              ) : (
                <span className="sp-later">
                  <Circle /> پیش رو
                </span>
              )}
            </div>
          ))}
        </Card>
        <Card title="گزارش یادگیری" icon={<GraduationCap />}>
          {metric('جلسات برگزارشده', fa(ledger.held.length))}
          {metric('زمان آموزش', fa(Math.floor(mins / 60)) + ' ساعت و ' + fa(mins % 60) + ' دقیقه')}
          {metric(
            'تکالیف انجام‌شده',
            fa(work.filter((l) => l.completed).length) + ' از ' + fa(work.length),
          )}
          {metric('مباحث باقی‌مانده', fa(topics.length - done))}
        </Card>
      </div>
    )
  }
  function metric(label: string, value: string) {
    return (
      <div className="sp-row sp-metric">
        <span>{label}</span>
        <b>{value}</b>
      </div>
    )
  }
  function finances() {
    const balances = ledger.held.filter((l) => ledger.due(l) > 0).reverse()
    return (
      <div className="sp-grid">
        <div className="sp-stack">
          <Card title="خلاصه حساب" icon={<Wallet />}>
            {metric('مانده بدهی', money(ledger.debt))}
            {metric('مجموع پرداخت‌ها', money(ledger.total))}
            {metric('اعتبار آزاد', money(ledger.credit))}
            {metric('پیش‌پرداخت کلاس‌های آینده', money(ledger.prepaid))}
            {pack && metric('ماندهٔ بستهٔ ' + fa(pack.size) + ' جلسه‌ای', fa(pack.left) + ' جلسه')}
          </Card>
          <Card title="جلسات تسویه‌نشده" icon={<CalendarDays />}>
            {rows(
              balances,
              (l) => (
                <button key={l.id} className="sp-row" onClick={() => setSelection(l.id)}>
                  <span className="sp-text">
                    <strong>{fullDate(l.date)}</strong>
                    <small>{range(l)}</small>
                  </span>
                  <b>{money(ledger.due(l))}</b>
                  <ChevronLeft />
                </button>
              ),
              'بدهی ثبت‌شده‌ای نداری.',
            )}
          </Card>
        </div>
        <Card title="تاریخچه پرداخت‌ها" icon={<ClipboardList />}>
          {rows(
            [...ledger.payments].reverse(),
            (p) => {
              const parts = ledger.allocated.get(p.id) ?? []
              const credit = ledger.net(p) - parts.reduce((n, v) => n + v.amount, 0)
              return (
                <details key={p.id} className="sp-receipt">
                  <summary>
                    <span>
                      {p.refundOf ? 'بازپرداخت · ' : ''}
                      {fullDate(p.date)}
                    </span>
                    <b>{money(p.refundOf ? -p.amount : p.amount)}</b>
                    <ChevronLeft />
                  </summary>
                  {parts.map(({ lesson, amount }) => (
                    <button className="sp-row" key={lesson.id} onClick={() => setSelection(lesson.id)}>
                      <span>
                        {lesson.status === 'held' ? 'جلسه' : 'پیش‌پرداخت'} {fullDate(lesson.date)}
                        <small>{range(lesson)}</small>
                      </span>
                      <b>{money(amount)}</b>
                      <ChevronLeft />
                    </button>
                  ))}
                  {ledger.refunded.has(p.id) && (
                    <small>برگشتی · {money(ledger.refunded.get(p.id)!)}</small>
                  )}
                  {p.refundOf && (
                    <small>
                      بابت پرداخت {fullDate(ledger.payments.find((r) => r.id === p.refundOf)!.date)}
                    </small>
                  )}
                  {credit > 0 && <small>اعتبار برای جلسات بعدی · {money(credit)}</small>}
                </details>
              )
            },
            'هنوز پرداختی ثبت نشده است.',
          )}
        </Card>
      </div>
    )
  }
  return (
    <div className="sp-shell">
      <header className="sp-header">
        <div className="sp-wrap">
          <button className="sp-logo" dir="ltr" onClick={() => change(0)} aria-label="P10 Academy">
            <Brand />
          </button>
          <div className="sp-nav" role="navigation" aria-label="بخش‌های پنل دانش‌آموز">
            {tabs.map(([label, Icon], i) => (
              <button
                key={label}
                onClick={() => change(i)}
                aria-current={page === i ? 'page' : undefined}
              >
                <Icon aria-hidden />
                {label}
              </button>
            ))}
          </div>
          <div className="sp-tools">
            <Theme />
            <button onClick={logout} disabled={busy}>
              <LogOut /> خروج
            </button>
          </div>
        </div>
      </header>
      <main className="sp-wrap sp-main">
        <div className="sp-heading">
          <h1>
            {page === 0 ? (
              <>
                سلام، <bdi>{student.name}</bdi>!
              </>
            ) : (
              ['', 'کلاس‌های من', 'تکالیف من', 'پیشرفت من', 'حساب من', 'دوره‌های ضبط‌شده'][page]
            )}
          </h1>
          <div>
            <time dateTime={date}>{fullDate(date)}</time>
            <button
              className="icon"
              title="تازه‌سازی"
              aria-label="تازه‌سازی اطلاعات"
              disabled={busy}
              onClick={() => {
                if (page === 5) setCourseRefresh((n) => n + 1)
                refresh()
              }}
            >
              <RefreshCw />
            </button>
          </div>
        </div>
        {waiting && (
          <div className="pwa-note">
            <span>نسخهٔ جدید آماده است.</span>
            <button className="link" disabled={busy || applying} onClick={applyUpdate}>
              به‌روزرسانی
            </button>
          </div>
        )}
        {page === 0 ? (
          home()
        ) : page === 1 ? (
          <Card title="برنامه کلاس‌ها" icon={<CalendarDays />}>
            <Filters items={filters} active={filter} select={choose} />
            {filter === 0 && (
              <small>ساعت‌ها به وقت تهران است. کلاس‌های هفتگی تا ۸ هفتهٔ آینده نمایش داده می‌شوند.</small>
            )}
            {rows(list[filter]!, lessonRow, 'در این بخش جلسه‌ای ثبت نشده است.')}
          </Card>
        ) : page === 2 ? (
          <Card title="تمرین‌های کلاس" icon={<BookOpenCheck />}>
            <Filters items={workFilters} active={filter} select={choose} />
            {rows(
              work.filter((l) => !filter || !!l.completed === (filter === 2)),
              taskRow,
              'تکلیفی در این بخش نیست.',
            )}
          </Card>
        ) : page === 3 ? (
          learning()
        ) : page === 5 ? (
          <StudentCourses studentId={student.id} key={courseRefresh + '-' + (data.courseKey ?? '')} />
        ) : (
          finances()
        )}
      </main>
      {detail && (
        <Modal title="جزئیات جلسه" busy={false} error="" close={() => setSelection(undefined)}>
          <div className="sp-detail">
            <h2>
              <bdi>{detail.topic || student.subject}</bdi>
            </h2>
            <p>
              {fullDate(detail.date)} · <bdi>{range(detail)}</bdi> به وقت تهران
            </p>
            {metric('وضعیت', statusLabel[detail.status])}
            {metric('نوع کلاس', detail.online ? 'آنلاین' : 'حضوری')}
            {metric('مدت جلسه', fa(detail.minutes) + ' دقیقه')}
            {(detail.status === 'held' || detail.status === 'planned') && (
              <>
                {detail.plan && <small>{ledger.bill.label(detail)}</small>}
                {metric('هزینه جلسه', money(ledger.bill.charge(detail)))}
                {metric('پرداخت شده', money(ledger.paid.get(detail.id) ?? 0))}
                {detail.status === 'held' && metric('مانده', money(ledger.due(detail)))}
              </>
            )}
            {detail.homework && (
              <section className="sp-assignment">
                <h3>
                  تکلیف <WorkStatus done={detail.completed} />
                </h3>
                <p dir="auto">{detail.homework}</p>
              </section>
            )}
            {future(detail, date, time) && (
              <div className="sp-buttons">
                <Room lesson={detail} />
                <button className="secondary" onClick={() => download(detail, student.subject)}>
                  <CalendarPlus /> افزودن به تقویم
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
