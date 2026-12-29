import { useMemo, useState, type FormEvent } from 'react'
import { ChevronDown, Pencil, Trash2 } from 'lucide-react'
import type { Data, Lesson, Payment, Student } from './model'
import { account, newLesson, removeLesson, replace, schedule, slotId, statusLabel } from './domain'
import { amount, fa, fullDate, latin, money, nowTime, range, today } from './dates'
import { applyPayment, paymentChoices, receiptDetails } from './payments'
import { PaymentImpact, ReceiptBreakdown } from './PaymentHistory'
import { blocksTime, conflicts } from './calendar-helpers'
import { duplicateLessons } from './lesson-duplicates'
import { DateField } from './DateField'
import { feeOn, planOn, slotsOn, rateOn } from './terms'
import { receiptNumber } from './receipt-number'
import { methods } from './payments'

export type Save = (data: Data, message: string) => void
function paymentInfo(form: HTMLFormElement) {
  const fields = new FormData(form)
  const method = fields.get('method') as Payment['method']
  const reference = latin(String(fields.get('reference') ?? '').trim())
  return { ...(method && { method }), ...(reference && { reference }) }
}
function TransferFields({ payment }: { payment?: Payment }) {
  return (
    <div className="transfer-fields">
      <label>
        روش پرداخت
        <select name="method" defaultValue={payment?.method ?? ''}>
          <option value="">انتخاب روش</option>
          {Object.entries(methods).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        شماره پیگیری
        <input
          name="reference"
          dir="ltr"
          maxLength={100}
          defaultValue={payment?.reference}
          placeholder="اختیاری"
        />
      </label>
    </div>
  )
}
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
  quick,
  remove,
}: {
  lesson?: Lesson
  day?: string
  edit: (l: Lesson) => void
  quick?: boolean
  remove: (l: Lesson) => void
} & Props) {
  const [draft, set] = useState(() => {
    if (lesson) return quick ? { ...lesson, status: 'held' as const } : lesson
    const date = day ?? today()
    const slots = slotsOn(s, date)
    const slot = slots.find((v) => v.day === new Date(date).getUTCDay()) ?? slots[0]
    return newLesson(s, date, slot?.time, slot?.minutes)
  })
  const saved = lesson && data.lessons.find((l) => l.id === lesson.id)
  const [customFee, setFee] = useState<string>()
  const [minutes, setMinutes] = useState(fa(draft.minutes))
  const [error, setError] = useState('')
  const [expanded, expand] = useState(!quick)
  const [pay, setPay] = useState(false)
  const [received, setReceived] = useState(today)
  const [paidAmount, setPaidAmount] = useState<string>()
  const [paymentId] = useState(() => crypto.randomUUID())
  const dayRows = schedule(data, draft.date, draft.date)
  const match = dayRows.find(
    (row) => row.id !== draft.id && blocksTime(row) && row.studentId === s.id && row.time === draft.time,
  )
  // Bind a fresh form to the weekly occurrence before calculating its balance.
  // A saved record must be opened explicitly so we never overwrite its details.
  const weekly = !lesson && match && !data.lessons.some((row) => row.id === match.id) ? match : undefined
  const duration = amount(minutes)
  const fixed =
    saved &&
    saved.date === draft.date &&
    (saved.minutes === duration || rateOn(s, draft.date).mode !== 'hour')
  const plan = fixed ? saved.plan : planOn(s, draft.date)
  const automaticFee = fixed ? saved.fee : feeOn(s, draft.date, duration)
  const fee = customFee ?? automaticFee.toLocaleString('fa-IR')
  const l = { ...draft, id: weekly?.id ?? draft.id, fee: amount(fee), minutes: duration }
  if (plan) l.plan = plan
  else delete l.plan
  const sameSlot = lesson && blocksTime(lesson) && slotId(lesson) === slotId(l)
  const occupied = !weekly && match && (!lesson || (blocksTime(l) && !sameSlot)) ? match : undefined
  const duplicate = sameSlot && match && blocksTime(l)
  const clashes = conflicts(l, dayRows).filter((row) => row.id !== match?.id)
  const lessons = replace(data.lessons, l)
  const balance = account({ ...data, lessons }, s.id)
  const charge = balance.bill.charge(l)
  const covered = balance.bill.owner(l).id !== l.id
  const remaining = balance.due(l)
  const paidNow = paidAmount === undefined ? remaining : amount(paidAmount)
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
    if (!duplicate && pay && remaining && blocksTime(l)) {
      if (!validNumber(paidNow) || !paidNow || paidNow > remaining)
        return setError('مبلغ پرداختی باید مثبت و حداکثر برابر با ماندهٔ همین جلسه باشد.')
      if (received > today()) return setError('تاریخ دریافت نمی‌تواند در آینده باشد.')
      payments.push({
        ...paymentInfo(e.currentTarget as HTMLFormElement),
        id: paymentId,
        studentId: s.id,
        date: received,
        amount: paidNow,
        lessonId: l.id,
        note: '',
      })
    }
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
            onClick={() => {
              if (status !== l.status) update({ status })
            }}
          >
            {status === 'planned' ? 'برنامه‌ریزی' : statusLabel[status]}
          </button>
        ))}
      </div>
      {!expanded ? (
        <div className="lesson-overview">
          <div>
            <b>{fullDate(l.date)}</b>
            <small>
              {range(l)} · {covered ? 'تحت پوشش طرح' : money(charge)}
            </small>
          </div>
          <button type="button" className="link" onClick={() => expand(true)}>
            <Pencil />
            تغییر جزئیات
          </button>
        </div>
      ) : (
        <>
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
                onChange={(e) => {
                  setMinutes(latin(e.target.value).replace(/\D/g, ''))
                  setPay(false)
                }}
              />
            </label>
          </div>
        </>
      )}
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
          {expanded && blocksTime(l) && (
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
              {l.plan && <small>{balance.bill.label(l)}</small>}
              {expanded && !covered && (
                <Toman
                  label="هزینه جلسه"
                  value={fee}
                  set={(v) => {
                    setFee(v)
                    setPay(false)
                  }}
                />
              )}
              {duplicate ? (
                <p className="warning">پیش از ثبت پرداخت، جلسه تکراری را در پرونده بررسی کنید.</p>
              ) : remaining ? (
                <div className="lesson-receipt">
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={pay}
                      onChange={(e) => {
                        setPay(e.target.checked)
                        setPaidAmount(undefined)
                        setReceived(today())
                        setError('')
                      }}
                    />
                    {l.status === 'planned' ? 'ثبت پیش‌پرداخت' : 'ثبت پرداخت'}{' '}
                    {money(pay ? paidNow : remaining)}
                  </label>
                  {pay ? (
                    <details className="more-fields">
                      <summary>
                        تغییر مبلغ یا تاریخ دریافت و ثبت روش پرداخت ·{' '}
                        {received === today() ? 'امروز' : fullDate(received)}
                      </summary>
                      <div className="stack">
                        <Toman
                          label="مبلغ پرداختی"
                          value={paidAmount ?? remaining.toLocaleString('fa-IR')}
                          set={setPaidAmount}
                        />
                        <DateField label="تاریخ دریافت" value={received} onChange={setReceived} />
                        <TransferFields />
                        {paidNow < remaining && (
                          <small>{money(remaining - paidNow)} ماندهٔ این جلسه</small>
                        )}
                      </div>
                    </details>
                  ) : (
                    l.status === 'held' && (
                      <small>
                        اگر شهریه را نگرفته‌اید، جلسه را ذخیره کنید و بعداً «پرداخت این جلسه» را بزنید.
                      </small>
                    )
                  )}
                </div>
              ) : (
                <p className="success">
                  {covered
                    ? 'شهریهٔ جداگانه برای این جلسه محاسبه نمی‌شود.'
                    : l.fee
                      ? 'هزینه این جلسه پرداخت شده است.'
                      : 'این جلسه رایگان است.'}
                </p>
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
      {lesson && data.lessons.some((row) => row.id === lesson.id) && (
        <button type="button" className="link danger lesson-delete-link" onClick={() => remove(lesson)}>
          <Trash2 />
          حذف جلسه
        </button>
      )}
    </form>
  )
}

export function DeleteLesson({
  student,
  data,
  lesson,
  cancel,
  busy,
  save,
}: Props & { lesson: Lesson; cancel: () => void }) {
  const updated = removeLesson(data, lesson.id)
  const before = account(data, student.id)
  const after = account(updated, student.id)
  if (updated === data) return <p role="alert">این جلسه دیگر در پرونده وجود ندارد.</p>
  return (
    <div className="stack">
      <div className="lesson-overview">
        <div>
          <b>
            {student.name} · {statusLabel[lesson.status]}
          </b>
          <small>
            {fullDate(lesson.date)} · {range(lesson)}
          </small>
          {blocksTime(lesson) && (
            <small>
              شهریه {money(before.bill.charge(lesson))} · پرداختی{' '}
              {money(before.paid.get(lesson.id) ?? 0)}
            </small>
          )}
        </div>
      </div>
      <p>فقط همین جلسه با مبحث و تکلیف آن حذف می‌شود. برنامهٔ هفتگی و جلسه‌های دیگر باقی می‌مانند.</p>
      <div className="lesson-impact">
        <span>
          بدهی{' '}
          <b>
            از {money(before.debt)} به {money(after.debt)}
          </b>
        </span>
        <span>
          اعتبار و پیش‌پرداخت{' '}
          <b>
            از {money(before.credit + before.prepaid)} به {money(after.credit + after.prepaid)}
          </b>
        </span>
      </div>
      {(before.paid.has(lesson.id) || before.payments.some((p) => p.lessonId === lesson.id)) && (
        <p className="warning">
          رسیدهای پرداخت حذف نمی‌شوند. مبلغ آزادشده ابتدا از قدیمی‌ترین بدهی‌ها کم می‌شود و باقی‌مانده
          اعتبار دانش‌آموز خواهد بود.
        </p>
      )}
      <button
        className="primary destructive"
        disabled={busy}
        onClick={() => save(updated, 'جلسه حذف شد')}
      >
        تأیید حذف جلسه
      </button>
      <button className="secondary" disabled={busy} onClick={cancel}>
        انصراف
      </button>
    </div>
  )
}

export function PaymentForm({
  data,
  student: s,
  payment: p,
  forLesson,
  save,
  remove,
  refund,
  busy,
}: Props & {
  payment?: Payment
  forLesson?: Lesson
  remove: (payment: Payment) => void
  refund: (p: Payment) => void
}) {
  const [id] = useState(() => p?.id ?? crypto.randomUUID())
  const day = today()
  const choices = useMemo(() => paymentChoices(data, s, day, p), [data, s, day, p])
  const { current, available, options, needsReview } = choices
  const [target, setTarget] = useState(() =>
    p ? (p.lessonId ?? '') : ((forLesson ?? choices.suggested)?.id ?? ''),
  )
  const selected = options.get(target)
  const defaultValue = (l?: Lesson) =>
    (l ? available(l) : needsReview ? '' : current.debt || feeOn(s, day) || '').toLocaleString('fa-IR')
  const [date, setDate] = useState(p?.date ?? day)
  const [value, setValue] = useState(() =>
    p ? p.amount.toLocaleString('fa-IR') : defaultValue(selected),
  )
  const [error, setError] = useState('')
  const text = (l: Lesson) =>
    fullDate(l.date) +
    ' · ' +
    fa(l.time) +
    ' · ' +
    (l.status === 'planned' ? 'پیش‌پرداخت' : statusLabel[l.status])
  const automatic = 'تسویه خودکار از قدیمی‌ترین بدهی و سپس اعتبار'
  const missing = 'جلسهٔ قبلی در دسترس نیست'
  const price = amount(value)
  const valid = validNumber(price) && price > 0
  const previous = p && p.lessonId === target
  // Existing automatic receipts can move when an explicit receipt is removed.
  // Never block a note correction or a reduction of an older, larger payment.
  const allowed = selected ? Math.max(available(selected), previous ? p.amount : 0) : 0
  const alreadyReturned = current.refunded.get(id) ?? 0
  const tooMuch = selected && blocksTime(selected) && price - alreadyReturned > allowed
  const draft: Payment = {
    id,
    amount: price,
    studentId: s.id,
    lessonId: target || null,
    date,
    note: p?.note ?? '',
  }
  const next =
    valid && !tooMuch && price >= alreadyReturned ? applyPayment(data, draft, selected) : undefined
  const after = next && account(next, s.id)
  const preview = after && receiptDetails(after, draft)
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    if (!valid) return setError('مبلغ پرداختی باید عددی مثبت و حداکثر یک تریلیون تومان باشد.')
    if (date > today()) return setError('تاریخ دریافت نمی‌تواند در آینده باشد.')
    if (price < alreadyReturned) return setError('مبلغ نمی‌تواند کمتر از بازپرداخت‌های این رسید باشد.')
    if (current.payments.some((row) => row.refundOf === id && row.date < date))
      return setError('تاریخ دریافت بعد از تاریخ بازپرداخت است.')
    if (target && !selected && !previous) return setError('جلسه در دسترس نیست. دوباره انتخاب کنید.')
    if (!next || tooMuch)
      return setError(
        forLesson
          ? 'مبلغ پرداختی نمی‌تواند بیشتر از ماندهٔ این جلسه باشد.'
          : 'مبلغ از ماندهٔ این جلسه بیشتر است. برای پرداخت چند جلسه یا ذخیرهٔ اعتبار، «تسویه خودکار» را انتخاب کنید.',
      )
    const note = String(new FormData(e.currentTarget).get('note') ?? '').trim()
    save(
      applyPayment(data, { ...draft, note, ...paymentInfo(e.currentTarget) }, selected),
      p ? 'تغییرات پرداخت ذخیره شد' : 'پرداخت ذخیره شد',
    )
  }
  return (
    <form className="stack receipt-form" onSubmit={submit} inert={busy} onChange={() => setError('')}>
      <div className="receipt-heading">
        <strong>{s.name}</strong>
        <small>بدهی فعلی {money(current.debt)}</small>
      </div>
      {needsReview && !p && !forLesson && (
        <p className="warning">
          ممکن است بدهی به دلیل تکرار جلسه بیشتر از مبلغ واقعی باشد. پیش از تسویه، بخش «جلسات» پرونده را
          بررسی کنید.
        </p>
      )}
      {forLesson ? (
        <div className="lesson-overview">
          <div>
            <b>
              {fullDate(forLesson.date)} · {range(forLesson)}
            </b>
            {forLesson.topic && <small>{forLesson.topic}</small>}
            <small>
              شهریه {money(forLesson.fee)} · ماندهٔ جلسه {money(current.due(forLesson))}
            </small>
          </div>
        </div>
      ) : (
        <label>
          بابت
          <span className="payment-target">
            <select
              value={target}
              onChange={(e) => {
                const v = e.target.value
                const l = options.get(v)
                setTarget(v)
                if (!p && (!value || value === defaultValue(selected))) setValue(defaultValue(l))
              }}
            >
              <option value="">{automatic}</option>
              {p?.lessonId && !options.has(p.lessonId) && <option value={p.lessonId}>{missing}</option>}
              {[
                { label: 'جلسات برگزارشده', rows: choices.held },
                { label: 'پیش‌پرداخت جلسات برنامه‌ریزی‌شده', rows: choices.planned },
                { label: 'جلسهٔ اولیه', rows: choices.inactive },
              ].map(
                ({ label, rows }) =>
                  rows.length > 0 && (
                    <optgroup key={label} label={label}>
                      {rows.map((l) => (
                        <option key={l.id} value={l.id}>
                          {text(l)}
                          {!p && ' · ' + money(available(l))}
                          {l.topic && ' · ' + l.topic.slice(0, 40)}
                        </option>
                      ))}
                    </optgroup>
                  ),
              )}
            </select>
            <span aria-hidden="true">
              {selected ? text(selected) : target ? missing : automatic}
              <ChevronDown />
            </span>
          </span>
        </label>
      )}
      <Toman label="مبلغ پرداختی" value={value} set={setValue} />
      {forLesson && after && <small>ماندهٔ این جلسه پس از پرداخت · {money(after.due(forLesson))}</small>}
      <DateField
        label="تاریخ دریافت"
        value={date}
        onChange={(date) => {
          setError('')
          setDate(date)
        }}
      />
      <details className="more-fields payment-more" open={!!(p?.method || p?.reference)}>
        <summary>روش پرداخت و شماره پیگیری</summary>
        <TransferFields payment={p} />
      </details>
      <label>
        یادداشت
        <input maxLength={Math.max(500, p?.note.length ?? 0)} name="note" defaultValue={p?.note} />
      </label>
      {!forLesson && after && preview && (
        <div className="receipt-preview" aria-live="polite">
          <b>جزئیات پرداخت</b>
          <ReceiptBreakdown receipt={preview} />
          {selected && blocksTime(selected) && after.due(selected) > 0 && (
            <small>ماندهٔ این جلسه پس از پرداخت · {money(after.due(selected))}</small>
          )}
          {p && <PaymentImpact before={current} after={after} />}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="primary">
        {p ? 'ذخیره تغییرات' : 'ثبت پرداخت'}
      </button>
      {p && current.net(p) > 0 && (
        <button className="secondary" type="button" disabled={busy} onClick={() => refund(p)}>
          ثبت بازپرداخت
        </button>
      )}
      {p && !alreadyReturned && (
        <button className="link danger" disabled={busy} type="button" onClick={() => remove(p)}>
          <Trash2 /> حذف پرداخت
        </button>
      )}
    </form>
  )
}

export function RefundForm({
  data,
  student: s,
  save,
  busy,
  original,
  editing,
  remove,
}: Props & {
  original: Payment
  editing?: Payment
  remove: (p: Payment) => void
}) {
  const [id] = useState(() => editing?.id ?? crypto.randomUUID())
  const before = account(data, s.id)
  const limit = before.net(original) + (editing?.amount ?? 0)
  const [value, setValue] = useState(() => (editing?.amount ?? limit).toLocaleString('fa-IR'))
  const [date, setDate] = useState(editing?.date ?? today())
  const [error, warn] = useState('')
  const price = amount(value)
  const posting: Payment = {
    id,
    amount: price,
    date,
    studentId: s.id,
    refundOf: original.id,
    lessonId: null,
    note: '',
  }
  const valid = validNumber(price) && price > 0 && price <= limit
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    if (!valid) return warn('مبلغ باید مثبت و حداکثر برابر با مبلغ قابل بازگشت باشد.')
    if (date < original.date || date > today())
      return warn('تاریخ بازپرداخت باید بین روز دریافت و امروز باشد.')
    const note = String(new FormData(e.currentTarget).get('note') ?? '').trim()
    save(applyPayment(data, { ...posting, note, ...paymentInfo(e.currentTarget) }), 'بازپرداخت ذخیره شد')
  }
  return (
    <form className="stack" onSubmit={submit} onChange={() => warn('')} inert={busy}>
      <strong>
        {s.name} · <bdi>{receiptNumber(original.id)}</bdi>
      </strong>
      <small>
        دریافت در {fullDate(original.date)} · {money(original.amount)}
        <br />
        قابل بازگشت · {money(limit)}
      </small>
      <p>مبلغی را که به دانش‌آموز برگرداندید وارد کنید. این ثبت فقط حساب پرونده را تغییر می‌دهد.</p>
      <Toman value={value} set={setValue} label="مبلغ بازپرداخت" />
      <DateField label="تاریخ بازپرداخت" value={date} onChange={setDate} />
      <TransferFields payment={editing} />
      <label>
        دلیل بازپرداخت
        <input name="note" defaultValue={editing?.note} maxLength={500} />
      </label>
      {valid && <PaymentImpact before={before} after={account(applyPayment(data, posting), s.id)} />}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>
        {editing ? 'ذخیره تغییرات' : 'تأیید ثبت بازپرداخت'}
      </button>
      {editing && (
        <button type="button" className="link danger" onClick={() => remove(editing)}>
          حذف بازپرداخت
        </button>
      )}
    </form>
  )
}
