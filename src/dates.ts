const zone = 'Asia/Tehran'
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: zone })
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: zone,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const year = new Intl.DateTimeFormat('fa-IR', { timeZone: 'UTC', year: 'numeric' })
const short = new Intl.DateTimeFormat('fa-IR', { timeZone: 'UTC', day: 'numeric', month: 'long' })
const weekday = new Intl.DateTimeFormat('fa-IR', { timeZone: 'UTC', weekday: 'long' })
export const today = () => dayFormat.format(new Date())
export const nowTime = () => clock.format(new Date())
export const addDays = (d: string, n: number) =>
  new Date(Date.parse(d) + 86400000 * n).toISOString().slice(0, 10)
export const weekStart = (d: string) => addDays(d, -((new Date(d).getUTCDay() + 1) % 7))
export const fullDate = (d: string) =>
  weekday.format(new Date(d)) + ' ' + shortDate(d) + ' ' + year.format(new Date(d))
export const shortDate = (d: string) => short.format(new Date(d))
export function relative(d: string) {
  const name = d === today() ? 'امروز' : d === addDays(today(), 1) ? 'فردا' : weekday.format(new Date(d))
  return name + '، ' + shortDate(d)
}
export const fa = (v: string | number) => String(v).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]!)
export const latin = (v: string) => v.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
export const amount = (v: string) => Number(latin(v).replace(/[٬,،\s]/g, ''))
export const money = (v: number) => v.toLocaleString('fa-IR') + ' تومان'
export function until(t: string, mins: number) {
  const end = (+t.slice(0, 2) * 60 + +t.slice(3) + mins) % 1440
  return String(Math.floor(end / 60)).padStart(2, '0') + ':' + String(end % 60).padStart(2, '0')
}
export const range = (l: { time: string; minutes: number }) =>
  fa(l.time) + ' تا ' + fa(until(l.time, l.minutes))
