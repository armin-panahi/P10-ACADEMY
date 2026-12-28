import type { Lesson } from './model'
import { nowTime, today, fa, addDays } from './dates'
export function reminderPreference() {
  return Number(localStorage.getItem('p10-reminder')) || 0
}
export async function requestReminder(minutes: number) {
  if (minutes && (!('Notification' in window) || (await Notification.requestPermission()) !== 'granted'))
    return false
  localStorage.setItem('p10-reminder', String(minutes))
  return true
}
export function minutesLeft(l: Lesson) {
  const diff = (Date.parse(l.date) - Date.parse(today())) / 86400000
  const toMin = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
  return diff * 1440 + toMin(l.time) - toMin(nowTime())
}
export function countdown(l: Lesson) {
  const n = minutesLeft(l)
  if (n <= 0) return 'در حال برگزاری'
  if (l.date > addDays(today(), 1)) return 'کلاس بعدی'
  return (
    'کلاس بعدی · ' +
    (n >= 60 ? fa(Math.floor(n / 60)) + ' ساعت' + (n % 60 ? ' و ' : '') : '') +
    (n % 60 ? fa(n % 60) + ' دقیقه' : '') +
    ' دیگر'
  )
}
export async function remind(rows: Lesson[]) {
  const lead = reminderPreference()
  if (!lead || !('Notification' in window) || Notification.permission !== 'granted') return
  for (const l of rows) {
    const n = minutesLeft(l)
    if (n > lead) break
    if (n <= 0) continue
    const tag = 'p10-' + l.id + '-' + l.date + '-' + l.time
    if (sessionStorage.getItem(tag)) continue
    const body = 'کلاس بعدی تا ' + fa(n) + ' دقیقه دیگر شروع می‌شود.'
    const registration =
      'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null
    if (registration?.active)
      await registration.showNotification('P10 Academy', {
        body,
        tag,
        icon: '/icon-192.png',
        lang: 'fa',
        dir: 'rtl',
      })
    else new Notification('P10 Academy', { body, tag, icon: '/icon-192.png', lang: 'fa', dir: 'rtl' })
    sessionStorage.setItem(tag, '1')
  }
}
