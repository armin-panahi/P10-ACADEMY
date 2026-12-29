import { useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { DateField } from './DateField'
import { fa, fullDate, money as toman, today } from './dates'
import { rateOn, ratePrice, sameRate, slotsOn, withRate, withSchedule } from './terms'
import type { Rate, Slot, Student } from './model'
import './student-form.css'

type Props = {
  student?: Student
  busy: boolean
  onSave: (student: Student) => void
}

type DraftSlot = Omit<Slot, 'minutes'> & { minutes: string }

const days = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه']
const week = [6, 0, 1, 2, 3, 4, 5]
const money = new Intl.NumberFormat('fa-IR')
type Mode = NonNullable<Rate['mode']>
type Size = NonNullable<Rate['size']>
const priceLabel = {
  session: 'مبلغ هر جلسه',
  hour: 'مبلغ هر ساعت',
  monthly: 'مبلغ هر ماه',
  package: 'مبلغ کل بسته',
}

export function priceSummary(rate: Rate) {
  const unit =
    rate.mode === 'package' ? 'بستهٔ ' + fa(rate.size!) + ' جلسه‌ای' : priceLabel[rate.mode ?? 'session']
  return unit + ' · ' + toman(ratePrice(rate))
}

function draftSlots(rows: Slot[]) {
  return rows.map(({ day, time, minutes }) => ({ day, time, minutes: String(minutes) }))
}

function latin(value: string) {
  return value.replace(/[۰-۹٠-٩]/g, (digit) => String(digit.charCodeAt(0) % 16))
}

function parseTime(value: string) {
  const match = /^(\d{1,2})(?::?(\d{2}))?$/.exec(latin(value.trim()))
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2] ?? 0)
  if (hour > 23 || minute > 59) return null
  return {
    time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    from: hour * 60 + minute,
  }
}

export function StudentForm({ student, onSave, busy }: Props) {
  // Keep the same identifier if the response was lost and the form is submitted again.
  const [id] = useState(() => student?.id ?? crypto.randomUUID())
  const [birthday, setBirthday] = useState(student?.birthday)
  const [day] = useState(today)
  const [start, setStart] = useState(() => (student && student.start > day ? student.start : day))
  const joined = student?.joined ?? student?.start ?? start
  const [rateDate, setRateDate] = useState(() => (joined > day ? joined : day))
  const initialRate = student && rateOn(student, rateDate)
  const [fee, setFee] = useState(() => (initialRate ? money.format(initialRate.fee) : ''))
  const [mode, setMode] = useState<Mode>(initialRate?.mode ?? 'session')
  const [discount, setDiscount] = useState(() => (initialRate?.discount ? fa(initialRate.discount) : ''))
  const [size, setSize] = useState<Size>(initialRate?.size ?? 4)
  const [slots, setSlots] = useState<DraftSlot[]>(() =>
    student ? draftSlots(slotsOn(student, start)) : [],
  )
  const [error, setError] = useState('')
  const amount = latin(fee).replace(/[,٬،\s]/g, '')
  const percent = latin(discount.trim())
  const validAmount = /^\d{1,13}$/.test(amount) && Number(amount) <= 1e12
  const validDiscount = /^\d{0,3}$/.test(percent) && Number(percent) <= 100
  const nextRate: Rate = {
    date: rateDate,
    fee: Number(amount),
    ...(mode !== 'session' ? { mode } : {}),
    ...(mode === 'package' ? { size } : {}),
    ...(Number(percent) ? { discount: Number(percent) } : {}),
  }
  const rateChanged = initialRate && !sameRate(initialRate, nextRate)
  const scheduleChanged =
    student && JSON.stringify(slots) !== JSON.stringify(draftSlots(slotsOn(student, start)))

  function chooseScheduleDate(date: string) {
    if (student && !scheduleChanged) setSlots(draftSlots(slotsOn(student, date)))
    setStart(date)
    setError('')
  }

  function chooseRateDate(date: string) {
    if (student && !rateChanged) {
      const rate = rateOn(student, date)
      setFee(money.format(rate.fee))
      setDiscount(rate.discount ? fa(rate.discount) : '')
      setMode(rate.mode ?? 'session')
      setSize(rate.size ?? 4)
    }
    setRateDate(date)
    setError('')
  }

  function updateSlot(index: number, patch: Partial<DraftSlot>) {
    setSlots((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  function addSlot() {
    const day = week.find((d) => !slots.some((slot) => slot.day === d)) ?? 6
    setSlots([...slots, { day, time: '16:00', minutes: '90' }])
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (birthday && birthday > today()) return setError('تاریخ تولد نمی‌تواند در آینده باشد.')
    const form = event.currentTarget
    const fields = new FormData(form)
    const read = (key: string) => String(fields.get(key) ?? '').trim()
    function fail(field: string, message: string) {
      setError(message)
      const input = form.elements.namedItem(field)
      if (input instanceof HTMLElement) {
        const details = input.closest('details')
        if (details) details.open = true
        input.focus()
      }
    }

    const name = read('name')
    const age = latin(read('age'))
    const subject = read('subject')
    if (!name) return fail('name', 'نام و نام خانوادگی را وارد کن.')
    if (age && (!/^\d+$/.test(age) || Number(age) < 1 || Number(age) > 120))
      return fail('age', 'سن باید عددی بین ۱ تا ۱۲۰ باشد.')
    if (!subject) return fail('subject', 'مبحث آموزشی را وارد کن.')
    if (!validAmount) return fail('fee', 'شهریه را با عدد صحیح به تومان وارد کن.')
    if (!validDiscount) return fail('discount', 'درصد تخفیف باید عددی صحیح از ۰ تا ۱۰۰ باشد.')
    if (student && rateChanged && rateDate < joined)
      return setError('تاریخ اجرای شهریه نمی‌تواند پیش از شروع آموزش باشد.')
    if (student && scheduleChanged && start < student.start)
      return setError('تاریخ اجرای برنامه نمی‌تواند پیش از شروع برنامهٔ اولیه باشد.')
    const effectiveStart = student?.start ?? (slots.length ? start : today())
    const date = new Date(effectiveStart)
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== effectiveStart)
      return fail('start', 'تاریخ شروع را بررسی کن.')

    const schedule: Slot[] = []
    const intervals: { day: number; from: number; to: number }[] = []
    for (const [i, slot] of slots.entries()) {
      const parsed = parseTime(slot.time)
      if (!parsed) return fail(`time${i}`, 'ساعت شروع را به شکل ۱۶:۳۰ وارد کن.')
      const duration = latin(slot.minutes.trim())
      const minutes = Number(duration)
      const to = parsed.from + minutes
      if (!/^\d+$/.test(duration) || minutes < 1 || to > 1440)
        return fail(
          `minutes${i}`,
          'مدت کلاس باید حداقل یک دقیقه باشد و کلاس تا پایان همان روز تمام شود.',
        )
      if (intervals.some((other) => other.day === slot.day && parsed.from < other.to && to > other.from))
        return fail(`time${i}`, `زمان کلاس‌های ${days[slot.day]} با هم تداخل دارد.`)
      intervals.push({ day: slot.day, from: parsed.from, to })
      schedule.push({ day: slot.day, time: parsed.time, minutes })
    }

    const meeting = read('meeting')
    if (meeting && (!URL.canParse(meeting) || new URL(meeting).protocol !== 'https:'))
      return fail('meeting', 'لینک کلاس باید با https:// شروع شود.')
    const profile: Student = {
      ...student,
      birthday,
      guardian: read('guardian'),
      guardianPhone: latin(read('guardianPhone')),
      joined: student ? joined : effectiveStart,
      online: fields.has('online'),
      meeting,
      id,
      archived: student?.archived ?? false,
      name,
      age: age ? Number(age) : null,
      grade: read('grade'),
      phone: latin(read('phone')),
      subject,
      fee: student?.fee ?? Number(amount),
      start: effectiveStart,
      slots: student?.slots ?? schedule,
    }
    const scheduled = student ? withSchedule(profile, start, schedule) : profile
    const updated = withRate(scheduled, { ...nextRate, date: student ? rateDate : effectiveStart })
    // At every boundary the active rate and weekly schedule must still
    // produce a valid lesson fee, including independently planned changes.
    const boundaries = [
      updated.start,
      ...(updated.schedules ?? []).map((r) => r.date),
      ...(updated.rates ?? []).map((r) => r.date),
    ]
    if (
      boundaries.some((date) =>
        slotsOn(updated, date).some((slot) => ratePrice(rateOn(updated, date), slot.minutes) > 1e12),
      )
    )
      return fail(
        'fee',
        'شهریهٔ یک نوبت از سقف یک تریلیون تومان بیشتر است. مبلغ یا مدت کلاس را بررسی کن.',
      )
    onSave(updated)
  }

  return (
    <form className="student-form" noValidate onSubmit={submit} onChange={() => setError('')}>
      <fieldset disabled={busy}>
        <div className="sf-fields">
          <label>
            نام و نام خانوادگی
            <input
              name="name"
              required
              maxLength={100}
              defaultValue={student?.name}
              autoComplete="off"
            />
          </label>
          <label>
            شماره تماس
            <input
              type="tel"
              dir="ltr"
              name="phone"
              maxLength={32}
              defaultValue={student?.phone}
              autoComplete="off"
            />
          </label>
          <label>
            سن
            <input name="age" inputMode="numeric" maxLength={3} defaultValue={student?.age ?? ''} />
          </label>
          <label>
            پایه تحصیلی
            <input name="grade" maxLength={100} defaultValue={student?.grade} />
          </label>
          <label>
            مبحث آموزشی
            <input name="subject" required maxLength={100} defaultValue={student?.subject} />
          </label>
          <label>
            شیوهٔ محاسبهٔ شهریه
            <select name="billingMode" value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
              <option value="session">جلسه‌ای</option>
              <option value="hour">ساعتی</option>
              <option value="monthly">ماهانه</option>
              <option value="package">بستهٔ آموزشی</option>
            </select>
          </label>
          <label>
            {priceLabel[mode]} (تومان)
            <input
              name="fee"
              inputMode="numeric"
              required
              value={fee}
              maxLength={17}
              onChange={(event) => setFee(event.target.value)}
              onBlur={() => {
                if (/^\d{1,13}$/.test(amount)) setFee(money.format(Number(amount)))
              }}
            />
          </label>
          <label>
            تخفیف (درصد)
            <input
              name="discount"
              inputMode="numeric"
              placeholder="۰"
              maxLength={3}
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
            />
          </label>
          {mode === 'package' && (
            <label>
              تعداد جلسات بسته
              <select
                name="packageSize"
                value={size}
                onChange={(e) => setSize(Number(e.target.value) as Size)}
              >
                {[4, 8, 12].map((n) => (
                  <option value={n} key={n}>
                    {fa(n)} جلسه
                  </option>
                ))}
              </select>
            </label>
          )}
          {(mode !== 'session' || nextRate.discount) && (
            <div className={mode === 'package' ? 'sf-quote' : 'sf-quote sf-wide'}>
              {validAmount && validDiscount && <b>{priceSummary(nextRate)}</b>}
              <small>
                {mode === 'hour'
                  ? 'هزینهٔ هر کلاس از روی مدت آن به دقیقه محاسبه می‌شود.'
                  : mode === 'monthly'
                    ? 'در هر ماه شمسی، با برگزاری اولین کلاس یک شهریه محاسبه می‌شود.'
                    : mode === 'package'
                      ? 'با اولین جلسهٔ هر بسته، مبلغ کامل آن محاسبه می‌شود. فقط کلاس‌های برگزارشده از بسته کم می‌شوند.'
                      : 'مبلغ نهایی پس از کسر تخفیف'}
              </small>
            </div>
          )}
        </div>
        {student && (rateChanged || rateDate !== day) && (
          <div className="sf-terms">
            <DateField label="تاریخ اجرای شهریه" value={rateDate} onChange={chooseRateDate} />
            <small>شهریهٔ جدید از این تاریخ تا تغییر بعدی برای جلسه‌های ثبت‌نشده محاسبه می‌شود.</small>
          </div>
        )}
        {student?.rates?.map(
          (row, i) =>
            row.date > day && (
              <button
                key={i}
                type="button"
                className="link sf-term-link"
                onClick={() => chooseRateDate(row.date)}
              >
                از {fullDate(row.date)} · {priceSummary(row)}
              </button>
            ),
        )}
        <details className="more-fields">
          <summary>تولد، اطلاعات والدین و کلاس آنلاین</summary>
          <div className="stack">
            <label className="class-kind">
              <input
                type="checkbox"
                checked={!!birthday}
                onChange={(e) => setBirthday(e.target.checked ? today() : undefined)}
              />
              ثبت تاریخ تولد
            </label>
            {birthday && <DateField label="تاریخ تولد" value={birthday} onChange={setBirthday} />}
            <div className="pair">
              <label>
                نام ولی
                <input name="guardian" maxLength={100} defaultValue={student?.guardian} />
              </label>
              <label>
                شماره تماس ولی
                <input
                  name="guardianPhone"
                  type="tel"
                  dir="ltr"
                  maxLength={32}
                  defaultValue={student?.guardianPhone}
                />
              </label>
            </div>
            <label className="check">
              <input type="checkbox" name="online" defaultChecked={student?.online} />
              کلاس‌ها به‌صورت آنلاین برگزار می‌شوند
            </label>
            <label>
              لینک کلاس
              <input
                dir="ltr"
                type="url"
                placeholder="https://"
                name="meeting"
                maxLength={1500}
                defaultValue={student?.meeting}
              />
            </label>
          </div>
        </details>
        <div className="sf-schedule">
          <div className="sf-heading">
            <strong>برنامه هفتگی</strong>
            <button type="button" className="secondary" onClick={addSlot}>
              <Plus size={16} /> افزودن زمان
            </button>
          </div>
          {!slots.length && <p>برای کلاس‌های بدون زمان ثابت، این بخش را خالی بگذار.</p>}
          {student && (scheduleChanged || start !== day) && (
            <div className="sf-terms">
              <DateField label="تاریخ اجرای برنامه" value={start} onChange={chooseScheduleDate} />
              <small>
                از این تاریخ تا تغییر بعدی، فقط نوبت‌های ثبت‌نشده تغییر می‌کنند. برای جابه‌جایی کلاس
                ذخیره‌شده یا پیش‌پرداخت‌شده، خود جلسه را ویرایش کن.
              </small>
            </div>
          )}
          {student?.schedules?.map(
            (row, i) =>
              row.date > day && (
                <button
                  key={i}
                  type="button"
                  className="link sf-term-link"
                  onClick={() => chooseScheduleDate(row.date)}
                >
                  برنامه از {fullDate(row.date)} · {fa(row.slots.length)} نوبت
                </button>
              ),
          )}
          {!student && slots.length > 0 && (
            <DateField label="تاریخ شروع برنامه" value={start} onChange={setStart} />
          )}
          {slots.map((slot, i) => (
            <div className="sf-slot" key={i}>
              <label>
                روز هفته
                <select
                  value={slot.day}
                  onChange={(event) => updateSlot(i, { day: Number(event.target.value) })}
                >
                  {week.map((day) => (
                    <option value={day} key={day}>
                      {days[day]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                ساعت شروع
                <input
                  dir="ltr"
                  name={`time${i}`}
                  inputMode="numeric"
                  maxLength={5}
                  value={slot.time}
                  onChange={(event) => updateSlot(i, { time: event.target.value })}
                  onBlur={() => updateSlot(i, { time: parseTime(slot.time)?.time ?? slot.time })}
                />
              </label>
              <label>
                مدت (دقیقه)
                <input
                  name={`minutes${i}`}
                  inputMode="numeric"
                  maxLength={4}
                  value={slot.minutes}
                  onChange={(event) => updateSlot(i, { minutes: event.target.value })}
                />
              </label>
              <button
                type="button"
                className="sf-remove"
                aria-label={`حذف زمان ${days[slot.day]}`}
                onClick={() => {
                  setSlots(slots.filter((_, n) => n !== i))
                  setError('')
                }}
              >
                <Trash2 size={18} />
              </button>
            </div>
          ))}
        </div>
        {error && (
          <p role="alert" className="sf-error">
            {error}
          </p>
        )}
        <button type="submit" className="primary">
          {busy ? 'در حال ذخیره…' : student ? 'ذخیره تغییرات' : 'افزودن دانش‌آموز'}
        </button>
      </fieldset>
    </form>
  )
}
