import { useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { DateField } from './DateField'
import { today } from './dates'
import type { Slot, Student } from './model'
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
  const [start, setStart] = useState(() => student?.start ?? today())
  const [fee, setFee] = useState(student ? money.format(student.fee) : '')
  const [slots, setSlots] = useState<DraftSlot[]>(
    () => student?.slots.map((slot) => ({ ...slot, minutes: String(slot.minutes) })) ?? [],
  )
  const [error, setError] = useState('')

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
    const amount = latin(fee).replace(/[,٬\s]/g, '')
    if (!name) return fail('name', 'نام و نام خانوادگی را وارد کن.')
    if (age && (!/^\d+$/.test(age) || Number(age) < 1 || Number(age) > 120))
      return fail('age', 'سن باید عددی بین ۱ تا ۱۲۰ باشد.')
    if (!subject) return fail('subject', 'مبحث آموزشی را وارد کن.')
    if (!/^\d{1,12}$/.test(amount)) return fail('fee', 'مبلغ هر جلسه را با عدد صحیح به تومان وارد کن.')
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
    onSave({
      ...student,
      birthday,
      rates:
        student && student.fee !== Number(amount)
          ? [
              ...(student.rates ?? [{ date: student.joined ?? student.start, fee: student.fee }]),
              { date: today(), fee: Number(amount) },
            ]
          : student?.rates,
      guardian: read('guardian'),
      guardianPhone: latin(read('guardianPhone')),
      joined: student?.joined ?? student?.start ?? start,
      online: fields.has('online'),
      meeting,
      id,
      archived: student?.archived ?? false,
      name,
      age: age ? Number(age) : null,
      grade: read('grade'),
      phone: latin(read('phone')),
      subject,
      fee: Number(amount),
      start: effectiveStart,
      slots: schedule,
    })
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
            مبلغ هر جلسه (تومان)
            <input
              name="fee"
              inputMode="numeric"
              required
              value={fee}
              maxLength={16}
              onChange={(event) => setFee(event.target.value)}
              onBlur={() => {
                const raw = latin(fee).replace(/[,٬\s]/g, '')
                if (/^\d{1,12}$/.test(raw)) setFee(money.format(Number(raw)))
              }}
            />
          </label>
        </div>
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
          {student && <p>تغییر برنامه روی جلسه‌های قبلی اثری ندارد.</p>}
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
