import jalaali from 'jalaali-js'
import { fa } from './dates'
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
      <span>{label}</span>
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
          {Array.from({ length: 41 }, (_, n) => years - 25 + n).map((y) => (
            <option key={y} value={y}>
              {fa(y)}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
