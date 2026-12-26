import jalaali from 'jalaali-js'
import { fa, today } from './dates'
import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { visibleDates } from './calendar-helpers'
const months = 'فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند'.split(' ')
const years = jalaali.toJalaali(new Date()).jy
export function DateField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (date: string) => void
}) {
  const [expanded, toggle] = useState(false)
  const { jy, jm, jd } = jalaali.toJalaali(
    new Date(value + 'T12:00:00Z').getUTCFullYear(),
    +value.slice(5, 7),
    +value.slice(8),
  )
  function update(y: number, m: number, d: number) {
    const { gy, gm, gd } = jalaali.toGregorian(y, m, Math.min(d, jalaali.jalaaliMonthLength(y, m)))
    onChange(new Date(Date.UTC(gy, gm - 1, gd)).toISOString().slice(0, 10))
  }
  return (
    <div className="date-field">
      <section className="date-label">
        <span>{label}</span>
        <button
          type="button"
          className="icon"
          aria-expanded={expanded}
          aria-label={'تقویم ' + label}
          onClick={() => toggle(!expanded)}
        >
          <CalendarDays />
        </button>
      </section>
      <div>
        <select aria-label={'روز ' + label} value={jd} onChange={(e) => update(jy, jm, +e.target.value)}>
          {Array.from({ length: jalaali.jalaaliMonthLength(jy, jm) }, (_, n) => (
            <option key={n} value={n + 1}>
              {fa(n + 1)}
            </option>
          ))}
        </select>
        <select aria-label={'ماه ' + label} value={jm} onChange={(e) => update(jy, +e.target.value, jd)}>
          {months.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <select aria-label={'سال ' + label} value={jy} onChange={(e) => update(+e.target.value, jm, jd)}>
          {Array.from({ length: 121 }, (_, n) => years - 105 + n).map((y) => (
            <option key={y} value={y}>
              {fa(y)}
            </option>
          ))}
        </select>
      </div>
      {expanded && (
        <section className="mini-month">
          {['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'].map((v) => (
            <b key={v}>{v}</b>
          ))}
          {Array.from({ length: (((new Date(value).getUTCDay() - jd + 2) % 7) + 7) % 7 }, (_, i) => (
            <span key={i} />
          ))}
          {visibleDates(value, 'month').map((d, i) => (
            <button
              type="button"
              aria-pressed={value === d}
              key={d}
              className={d === today() ? 'current' : ''}
              onClick={() => {
                onChange(d)
                toggle(false)
              }}
            >
              {fa(i + 1)}
            </button>
          ))}
        </section>
      )}
    </div>
  )
}
