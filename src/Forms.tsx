import { useState, type FormEvent } from 'react'
import { ChevronDown, Trash2 } from 'lucide-react'
import type { Data, Lesson, Payment, Student } from './model'
import { account, newLesson, replace, schedule, slotId, statusLabel } from './domain'
import { addDays, amount, fa, fullDate, latin, money, nowTime, today } from './dates'
import { blocksTime, conflicts } from './calendar-helpers'
import { duplicateLessons } from './lesson-duplicates'
import { DateField } from './DateField'

export type Save = (data: Data, message: string) => void
type Props = { data: Data; student: Student; save: Save; busy: boolean }
function validNumber(n: number) {
  return Number.isSafeInteger(n) && n >= 0 && n <= 1e12
}
function Toman({ value, set, label }: { value: string; set: (v: string) => void; label: string }) {
  return (
    <label>
      {label} (تومان)
      <input
        required
        inputMode="numeric"
        value={value}
        onChange={(e) => {
          const digits = latin(e.target.value).replace(/[٬,،\s]/g, '')
          if (/^\d{0,13}$/.test(digits)) set(digits ? (+digits).toLocaleString('fa-IR') : '')
        }}
      />
    </label>
  )
}
export function LessonForm({
  student: s,
  data,
  save,
  lesson,
  busy,
  day,
  edit,
}: { lesson?: Lesson; day?: string; edit: (l: Lesson) => void } & Props) {
  const [draft, set] = useState(() => {
    if (lesson) return lesson
    const date = day ?? today()
    const slot = s.slots.find((v) => v.day === new Date(date).getUTCDay()) ?? s.slots[0]
    return newLesson(s, date, slot?.time, slot?.minutes)
  })
  const [fee, setFee] = useState(draft.fee.toLocaleString('fa-IR'))
  const [minutes, setMinutes] = useState(fa(draft.minutes))
  const [error, setError] = useState('')
  const [pay, setPay] = useState(false)
  const [paymentId] = useState(() => crypto.randomUUID())
  const dayRows = schedule(data, draft.date, draft.date)
  const match = dayRows.find(
    (row) => row.id !== draft.id && blocksTime(row) && row.studentId === s.id && row.time === draft.time,
  )
  // Bind a fresh form to the weekly occurrence before calculating its balance.
  // A saved record must be opened explicitly so we never overwrite its details.
  const weekly = !lesson && match && !data.lessons.some((row) => row.id === match.id) ? match : undefined
  const l = { ...draft, id: weekly?.id ?? draft.id, fee: amount(fee), minutes: amount(minutes) }
  const sameSlot = lesson && blocksTime(lesson) && slotId(lesson) === slotId(l)
  const occupied = !weekly && match && (!lesson || (blocksTime(l) && !sameSlot)) ? match : undefined
  const duplicate = sameSlot && match && blocksTime(l)
  const clashes = conflicts(l, dayRows).filter((row) => row.id !== match?.id)
  const lessons = replace(data.lessons, l)
  const balance = account({ ...data, lessons }, s.id)
  const remaining = balance.due(l)
  const update = (patch: Partial<Lesson>) => {
    set({ ...draft, ...patch })
    setError('')
    setPay(false)
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || occupied) return
    if (duplicate && lesson.status === 'planned' && l.status === 'held')
      return setError('ابتدا از بخش جلسات پرونده، جلسه تکراری را بررسی کنید.')
    if (!validNumber(l.fee)) return setError('مبلغ جلسه را بررسی کنید.')
    if (
      !Number.isInteger(l.minutes) ||
      l.minutes < 1 ||
      +l.time.slice(0, 2) * 60 + +l.time.slice(3) + l.minutes > 1440
    )
      return setError('مدت جلسه را طوری وارد کنید که کلاس تا پایان همین روز تمام شود.')
    if (l.status === 'held' && l.date + l.time > today() + nowTime())
      return setError('زمان شروع این کلاس هنوز نرسیده است.')
    if (l.online && l.meeting && (!URL.canParse(l.meeting) || new URL(l.meeting).protocol !== 'https:'))
      return setError('برای کلاس آنلاین یک لینک با https:// وارد کنید.')
    const payments = [...data.payments]
    if (!duplicate && pay && remaining && blocksTime(l))
      payments.push({
        id: paymentId,
        studentId: s.id,
        date: today(),
        amount: remaining,
        lessonId: l.id,
        note: '',
      })
    save({ ...data, lessons, payments }, 'جلسه ذخیره شد')
  }
  return (
    <form className="stack" onSubmit={submit} inert={busy}>
      <strong>
        {s.name} · <bdi>{s.subject}</bdi>
      </strong>
      <div className="segments">
        {(['planned', 'held', 'absent', 'cancelled'] as const).map((status) => (
          <button
            key={status}
            aria-pressed={status === l.status}
            type="button"
            onClick={() => update({ status })}
          >
            {status === 'planned' ? 'برنامه‌ریزی' : statusLabel[status]}
          </button>
        ))}
      </div>
      <DateField label="تاریخ جلسه" value={l.date} onChange={(date) => update({ date })} />
      <div className="pair lesson-time">
        <label>
          ساعت شروع
          <input
            type="time"
            required
            value={l.time}
            onChange={(e) => update({ time: e.target.value })}
          />
        </label>
        <label>
          مدت (دقیقه)
          <input
            inputMode="numeric"
            required
            maxLength={4}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </label>
      </div>
      {occupied ? (
        <div className="stack">
          <p className="warning" role="status">
            برای این دانش‌آموز در همین ساعت یک جلسه ثبت شده است ({statusLabel[occupied.status]}).
            {lesson ? ' زمان دیگری انتخاب کنید.' : ' برای ثبت تغییرات همان جلسه را باز کنید.'}
          </p>
          {!lesson && (
            <button type="button" className="primary" onClick={() => edit(occupied)}>
              ویرایش جلسه موجود
            </button>
          )}
        </div>
      ) : (
        <>
          {weekly && <small>این تغییرات روی همان جلسهٔ برنامهٔ هفتگی ثبت می‌شود.</small>}
          {clashes.length > 0 && (
            <p className="warning">
              تداخل با کلاس{' '}
              {clashes
                .map(
                  (v) => data.students.find((s) => s.id === v.studentId)?.name + '، ساعت ' + fa(v.time),
                )
                .join(' و ')}
            </p>
          )}
          {['planned', 'held'].includes(l.status) && (
            <div className="class-kind">
              <label>
                <input
                  type="checkbox"
                  checked={!!l.online}
                  onChange={(e) =>
                    set({
                      ...draft,
                      online: e.target.checked,
                      meeting: draft.meeting ?? s.meeting ?? '',
                    })
                  }
                />
                کلاس آنلاین
              </label>
              {l.online && (
                <input
                  dir="ltr"
                  aria-label="لینک این جلسه"
                  type="url"
                  placeholder="https://"
                  maxLength={1500}
                  value={l.meeting ?? ''}
                  onChange={(e) => set({ ...draft, meeting: e.target.value })}
                />
              )}
            </div>
          )}
          {l.status === 'held' && (
            <>
              <label>
                مبحث تدریس‌شده
                <input
                  placeholder={s.subject}
                  maxLength={500}
                  value={l.topic}
                  onChange={(e) => set({ ...draft, topic: e.target.value })}
                />
              </label>
              <label>
                تکلیف
                <textarea
                  rows={2}
                  maxLength={10000}
                  value={l.homework}
                  onChange={(e) => set({ ...draft, homework: e.target.value, completed: false })}
                />
              </label>
              {l.homework.trim() && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!!l.completed}
                    onChange={(e) => set({ ...draft, completed: e.target.checked })}
                  />
                  تکلیف انجام شده است
                </label>
              )}
            </>
          )}
          {l.status === 'held' || l.status === 'planned' ? (
            <>
              <Toman
                label="هزینه جلسه"
                value={fee}
                set={(v) => {
                  setFee(v)
                  setPay(false)
                }}
              />
              {duplicate ? (
                <p className="warning">پیش از ثبت پرداخت، جلسه تکراری را در پرونده بررسی کنید.</p>
              ) : remaining ? (
                <label className="check">
                  <input type="checkbox" checked={pay} onChange={(e) => setPay(e.target.checked)} />
                  {l.status === 'planned' ? 'ثبت پیش‌پرداخت' : 'ثبت پرداخت'} {money(remaining)}
                </label>
              ) : (
                <p className="success">
                  {l.fee ? 'هزینه این جلسه پرداخت شده است.' : 'این جلسه رایگان است.'}
                </p>
              )}
              {!duplicate && l.status === 'held' && !!remaining && !pay && (
                <small>{money(remaining)} در بدهی این جلسه باقی می‌ماند.</small>
              )}
              {l.status === 'planned' && balance.credit > 0 && (
                <small>
                  اعتبار آزاد برای جلسات بعدی‌ {money(balance.credit)} است و هنگام ثبت برگزاری محاسبه
                  می‌شود.
                </small>
              )}
            </>
          ) : (
            <p className="muted">
              این جلسه هزینه ندارد و در تعداد جلسات حساب نمی‌شود. مبلغ پرداختی برای جلسه بعد می‌ماند.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            {busy ? 'در حال ذخیره…' : 'ذخیره جلسه'}
          </button>
        </>
      )}
    </form>
  )
}

export function PaymentForm({
  data,
  student: s,
  payment: p,
  save,
  busy,
}: Props & { payment?: Payment }) {
  const [id] = useState(() => p?.id ?? crypto.randomUUID())
  const [target, setTarget] = useState(p?.lessonId ?? '')
  const [date, setDate] = useState(p?.date ?? today())
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const existing = data.payments.filter((v) => v.id !== p?.id)
  const a = account({ ...data, payments: existing }, s.id)
  // An old double charge can overstate the balance. Don't suggest that
  // number as the payment amount before the teacher has reviewed it.
  const needsReview = !p && duplicateLessons(a.lessons).length > 0
  const suggested = needsReview ? '' : a.debt || s.fee || ''
  const [value, setValue] = useState((p?.amount ?? suggested).toLocaleString('fa-IR'))
  const options = new Map<string, Lesson>()
  const allocation = (l?: Lesson) =>
    l
      ? fullDate(l.date) + ' · ' + fa(l.time) + ' · ' + statusLabel[l.status]
      : 'تسویه قدیمی‌ترین بدهی‌ها و اعتبار برای آینده'
  for (const l of [...a.held, ...schedule(data, today(), addDays(today(), 55)), ...a.lessons]) {
    if (
      l.studentId === s.id &&
      (l.id === p?.lessonId || (['held', 'planned'].includes(l.status) && a.due(l)))
    )
      options.set(l.id, l)
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    if (!validNumber(amount(value)) || !amount(value))
      return setError('مبلغ پرداختی باید عددی مثبت باشد.')
    if (date > today()) return setError('تاریخ دریافت نمی‌تواند در آینده باشد.')
    const note = String(new FormData(e.currentTarget).get('note') ?? '').trim()
    const payment = {
      id,
      amount: amount(value),
      studentId: s.id,
      lessonId: target || null,
      date,
      note,
    }
    const l = options.get(target)
    save(
      {
        ...data,
        payments: p
          ? data.payments.map((row) => (row.id === id ? payment : row))
          : [...existing, payment],
        lessons: l && !data.lessons.some((row) => row.id === l.id) ? [...data.lessons, l] : data.lessons,
      },
      'پرداخت ذخیره شد',
    )
  }
  return (
    <form className="stack" onSubmit={submit} inert={busy}>
      <strong>
        {s.name} · بدهی فعلی {money(account(data, s.id).debt)}
      </strong>
      {needsReview && (
        <p className="warning">
          ممکن است بدهی به دلیل تکرار جلسه بیشتر از مبلغ واقعی باشد. پیش از تسویه، بخش «جلسات» پرونده را
          بررسی کنید.
        </p>
      )}
      <label>
        بابت
        <span className="payment-target">
          <select
            value={target}
            onChange={(e) => {
              const v = e.target.value
              setTarget(v)
              const l = options.get(v)
              if (!p) setValue((l ? a.due(l) : suggested).toLocaleString('fa-IR'))
            }}
          >
            <option value="">{allocation()}</option>
            {[...options.values()].map((l) => (
              <option key={l.id} value={l.id}>
                {allocation(l)}
              </option>
            ))}
          </select>
          <span aria-hidden="true">
            {allocation(options.get(target))}
            <ChevronDown />
          </span>
        </span>
      </label>
      <Toman label="مبلغ پرداختی" value={value} set={setValue} />
      <DateField label="تاریخ دریافت" value={date} onChange={setDate} />
      <label>
        یادداشت
        <input maxLength={500} name="note" defaultValue={p?.note} />
      </label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="primary">
        {p ? 'ذخیره تغییرات' : 'ثبت پرداخت'}
      </button>
      {p && (
        <button
          className="danger secondary"
          disabled={busy}
          type="button"
          onClick={() =>
            confirm ? save({ ...data, payments: existing }, 'پرداخت حذف شد') : setConfirm(true)
          }
        >
          <Trash2 />
          {confirm ? 'تأیید حذف پرداخت و محاسبه مجدد مانده' : 'حذف پرداخت'}
        </button>
      )}
    </form>
  )
}
