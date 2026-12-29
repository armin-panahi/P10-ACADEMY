import { useMemo, useState, type DragEvent } from 'react'
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock3,
  GripVertical,
  TriangleAlert,
} from 'lucide-react'
import {
  blocksTime,
  conflicts,
  freeSlots,
  moveDate,
  startMinutes,
  visibleDates,
  type View,
} from './calendar-helpers'
import { fa, fullDate, money, range, relative, shortDate, today } from './dates'
import { feeOn, planOn } from './terms'
import { replace, schedule, statusLabel } from './domain'
import { Modal, Person } from './UI'
import type { Data, Lesson } from './model'
import { PeriodActions } from './PeriodActions'
import './calendar.css'

type Props = {
  data: Data
  onLesson: (lesson: Lesson) => void
  onNew: (date: string) => void
  save: (data: Data, message: string) => Promise<boolean>
  busy: boolean
  error: string
  clear: () => void
}

const views = { day: 'روز', week: 'هفته', month: 'ماه' }
const weekdays = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const month = new Intl.DateTimeFormat('fa-IR', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const year = new Intl.DateTimeFormat('fa-IR', { timeZone: 'UTC', year: 'numeric' })
const timeOf = (minutes: number) =>
  fa(String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0'))

function period(days: string[], view: View) {
  const start = days[0]!
  if (view === 'day') return fullDate(start)
  if (view === 'month') return month.format(new Date(start))
  const end = days[days.length - 1]!
  return shortDate(start) + ' تا ' + shortDate(end) + ' ' + year.format(new Date(end))
}

export function Calendar({ data, onLesson, onNew, save, busy, error, clear }: Props) {
  const [view, setView] = useState<View>('week')
  const [selected, select] = useState(today)
  const [available, setAvailable] = useState(false)
  const [from, setFrom] = useState('08:00')
  const [to, setTo] = useState('22:00')
  const [dragged, setDragged] = useState<Lesson>()
  const [hover, setHover] = useState('')
  const [moving, setMoving] = useState<Lesson>()
  const current = today()
  const dates = useMemo(() => visibleDates(selected, view), [selected, view])
  const first = dates[0]!
  const last = dates[dates.length - 1]!
  const byDay = useMemo(() => {
    const groups = new Map<string, Lesson[]>()
    for (const lesson of schedule(data, first, last)) {
      if (!groups.has(lesson.date)) groups.set(lesson.date, [])
      groups.get(lesson.date)!.push(lesson)
    }
    return groups
  }, [data, first, last])
  const people = useMemo(() => new Map(data.students.map((s) => [s.id, s])), [data.students])
  const list = (d: string) => byDay.get(d) ?? []
  const names = (items: Lesson[]) => items.map((item) => people.get(item.studentId)?.name).join('، ')
  const validHours = from && to && from < to
  const collisions = moving ? conflicts(moving, list(moving.date)) : []
  const occupied =
    moving && collisions.some((l) => l.studentId === moving.studentId && l.time === moving.time)
  const leading = (new Date(first).getUTCDay() + 1) % 7

  function stopDrag() {
    setDragged(undefined)
    setHover('')
  }

  function closeMove() {
    setMoving(undefined)
    clear()
  }

  function target(date: string) {
    return {
      'data-over': hover === date && dragged?.date !== date,
      onDragOver(event: DragEvent) {
        if (!dragged || busy || dragged.date === date) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        setHover(date)
      },
      onDragLeave(event: DragEvent) {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHover('')
      },
      onDrop(event: DragEvent) {
        event.preventDefault()
        if (!busy && dragged?.status === 'planned' && dragged.date !== date) {
          const student = people.get(dragged.studentId)!
          const moved = { ...dragged, date, fee: feeOn(student, date, dragged.minutes) }
          const plan = planOn(student, date)
          if (plan) moved.plan = plan
          else delete moved.plan
          setMoving(moved)
        }
        stopDrag()
      },
    }
  }

  function lessonRow(l: Lesson) {
    const draggable = !busy && view !== 'day' && l.status === 'planned'
    const overlaps = conflicts(l, list(l.date))
    return (
      <button
        key={l.id}
        className="row cal-lesson"
        onClick={() => onLesson(l)}
        disabled={busy}
        draggable={draggable}
        onDragStart={(event) => {
          if (!draggable) return
          event.dataTransfer.setData('application/x-academy-lesson', l.id)
          event.dataTransfer.effectAllowed = 'move'
          setDragged(l)
        }}
        onDragEnd={stopDrag}
      >
        {draggable && <GripVertical className="cal-grip" aria-hidden />}
        <Person s={people.get(l.studentId)!} />
        <span className="when">
          {range(l)}
          <small className={l.status === 'held' ? 'success' : ''}>{statusLabel[l.status]}</small>
        </span>
        {overlaps.length > 0 && (
          <span className="cal-warning">
            <TriangleAlert />
            <span>تداخل با {names(overlaps)}</span>
          </span>
        )}
      </button>
    )
  }

  function agenda(date: string) {
    const rows = list(date)
    const free = available && validHours ? freeSlots(rows, startMinutes(from), startMinutes(to)) : []
    return (
      <section key={date} className="cal-agenda" {...target(date)}>
        <div className="cal-date">
          <button
            className="link"
            aria-label={'نمایش ' + fullDate(date)}
            aria-current={date === current ? 'date' : undefined}
            onClick={() => {
              select(date)
              setView('day')
            }}
          >
            {relative(date)}
          </button>
          <button className="icon" title={'جلسه جدید در ' + fullDate(date)} onClick={() => onNew(date)}>
            <CalendarPlus />
          </button>
        </div>
        <div className="cal-entries">
          {rows.map(lessonRow)}
          {!rows.length && !(available && validHours) && <small>کلاسی ندارید</small>}
          {available && validHours && (
            <div className="cal-free">
              <strong>زمان آزاد</strong>
              {free.length ? (
                free.map(({ start, end }) => (
                  <span key={start}>
                    {timeOf(start)} تا {timeOf(end)}
                  </span>
                ))
              ) : (
                <span>بازه خالی ندارید</span>
              )}
            </div>
          )}
        </div>
      </section>
    )
  }

  return (
    <section className="card cal">
      <div className="cal-tools">
        <div className="cal-period">
          <button
            className="icon"
            aria-label={views[view] + ' قبل'}
            onClick={() => select(moveDate(selected, view, -1))}
          >
            <ChevronRight />
          </button>
          <b aria-live="polite">{period(dates, view)}</b>
          <button
            className="icon"
            aria-label={views[view] + ' بعد'}
            onClick={() => select(moveDate(selected, view, 1))}
          >
            <ChevronLeft />
          </button>
          <button className="link" onClick={() => select(today())}>
            امروز
          </button>
        </div>
        <div className="cal-mode">
          <div className="segments">
            {(Object.keys(views) as View[]).map((v) => (
              <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>
                {views[v]}
              </button>
            ))}
          </div>
          <button
            className="link cal-slots"
            aria-pressed={available}
            onClick={() => setAvailable(!available)}
          >
            <Clock3 /> زمان آزاد
          </button>
          <PeriodActions
            data={data}
            start={first}
            end={last}
            save={save}
            busy={busy}
            error={error}
            clear={clear}
          />
        </div>
      </div>
      {available && (
        <div className="cal-hours">
          <label>
            از ساعت
            <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            تا ساعت
            <input type="time" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          {!validHours && <small role="alert">ساعت پایان باید بعد از ساعت شروع باشد.</small>}
        </div>
      )}
      {view === 'month' && (
        <div className="cal-month">
          {weekdays.map((name) => (
            <span key={name}>
              <span className="cal-day-name">{name}</span>
              <abbr title={name} aria-label={name}>
                {name[0]}
              </abbr>
            </span>
          ))}
          {Array.from({ length: leading }, (_, i) => (
            <span key={i} aria-hidden />
          ))}
          {dates.map((day, i) => {
            const rows = list(day)
            const count = rows.filter(blocksTime).length
            const conflict = rows.some((l) => conflicts(l, rows).length)
            const label = fullDate(day) + '، ' + fa(count) + ' کلاس' + (conflict ? '، تداخل زمانی' : '')
            return (
              <button
                key={day}
                {...target(day)}
                aria-pressed={day === selected}
                aria-current={day === current ? 'date' : undefined}
                aria-label={label}
                title={label}
                onClick={() => select(day)}
              >
                <b>{fa(i + 1)}</b>
                {count > 0 && (
                  <span className={conflict ? 'cal-clash' : ''}>
                    {fa(count)}
                    <span> کلاس</span>
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
      {(view === 'month' ? [selected] : dates).map(agenda)}
      {moving && (
        <Modal title="جابه‌جایی جلسه" close={closeMove} busy={busy} error={error}>
          <div className="stack">
            <p>
              کلاس {people.get(moving.studentId)?.name} به {fullDate(moving.date)}، ساعت {range(moving)}{' '}
              منتقل شود؟
            </p>
            <small>
              برنامه هفتگی تغییری نمی‌کند. تعرفهٔ تاریخ مقصد · {money(moving.fee)}
              {moving.plan?.mode === 'package' ? ' برای کل بسته' : moving.plan ? ' برای کل ماه' : ''}
            </small>
            {occupied ? (
              <p role="alert">
                برای این دانش‌آموز در ساعت مقصد یک کلاس وجود دارد. زمان دیگری انتخاب کنید.
              </p>
            ) : (
              collisions.length > 0 && (
                <p role="alert">این ساعت با کلاس {names(collisions)} تداخل دارد.</p>
              )
            )}
            <div className="pair">
              <button
                className="primary"
                disabled={busy || !!occupied}
                onClick={async () => {
                  if (occupied) return
                  const next = { ...data, lessons: replace(data.lessons, moving) }
                  if (await save(next, 'جلسه جابه‌جا شد')) {
                    setMoving(undefined)
                    select(moving.date)
                  }
                }}
              >
                {collisions.length && !occupied ? 'با وجود تداخل منتقل کن' : 'تأیید جابه‌جایی'}
              </button>
              <button className="secondary" disabled={busy} onClick={closeMove}>
                انصراف
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
