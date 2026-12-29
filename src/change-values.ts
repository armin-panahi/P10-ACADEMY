import type { Data, Slot, Rate } from './model'
import { statusLabel } from './domain'
import { fa, fullDate, money } from './dates'

export const fields: Record<string, string> = {
  name: 'نام',
  phone: 'تلفن',
  guardian: 'ولی',
  guardianPhone: 'تلفن ولی',
  learning: 'مسیر آموزش',
  birthday: 'تولد',
  age: 'سن',
  grade: 'پایه',
  subject: 'مبحث',
  joined: 'تاریخ پیوستن',
  start: 'شروع',
  archived: 'بایگانی',
  online: 'آنلاین',
  meeting: 'لینک کلاس',
  rates: 'تعرفه‌ها',
  slots: 'نوبت‌ها',
  schedules: 'برنامه‌ها',
  skippedSlots: 'نوبت‌های حذف‌شده',
  fee: 'شهریه',
  plan: 'طرح',
  time: 'ساعت',
  date: 'تاریخ',
  minutes: 'دقیقه',
  status: 'وضعیت',
  topic: 'موضوع',
  homework: 'تکلیف',
  completed: 'انجام تکلیف',
  amount: 'مبلغ',
  note: 'یادداشت',
  lessonId: 'جلسه',
  method: 'روش پرداخت',
  reference: 'پیگیری',
  refundOf: 'بازپرداخت رسید',
  level: 'سطح',
  notes: 'یادداشت',
  projects: 'پروژه',
  strengths: 'نقاط قوت',
  focus: 'تمرکز',
  topics: 'مباحث',
  title: 'عنوان',
  state: 'وضعیت',
  mode: 'طرح',
  size: 'تعداد',
  discount: 'تخفیف',
}
const names: Record<string, string> = {
  ...statusLabel,
  session: 'جلسه‌ای',
  hour: 'ساعتی',
  monthly: 'ماهانه',
  package: 'بسته',
  cash: 'نقدی',
  card: 'کارت',
  transfer: 'انتقال بانکی',
  online: 'آنلاین',
  other: 'سایر',
  done: 'انجام شده',
  current: 'در حال آموزش',
  todo: 'باقی‌مانده',
}
export function show(value: unknown, key: string, data: Data): string {
  if (value === undefined || value === null || value === '') return key === 'lessonId' ? 'خودکار' : '—'
  if (key === 'fee' || key === 'amount') return money(Number(value))
  if (typeof value === 'boolean') return value ? 'بله' : 'خیر'
  if (['date', 'start', 'birthday', 'joined'].includes(key)) return fullDate(String(value))
  if (key === 'lessonId') {
    const lesson = data.lessons.find((l) => l.id === value)
    return lesson
      ? fullDate(lesson.date) + ' · ' + fa(lesson.time)
      : 'جلسهٔ قبلی ' + String(value).slice(-8)
  }
  if (key === 'slots')
    return (
      (value as Slot[])
        .map(
          (l) =>
            ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'][l.day] +
            ' ' +
            fa(l.time) +
            ' · ' +
            fa(l.minutes) +
            ' دقیقه',
        )
        .join('، ') || 'بدون نوبت'
    )
  if (key === 'rates') return (value as Rate[]).map((r) => show(r, '', data)).join(' / ')
  if (Array.isArray(value)) return value.map((v) => show(v, '', data)).join('، ') || '—'
  if (typeof value === 'object')
    return Object.entries(value)
      .filter(([k]) => fields[k])
      .map(([k, v]) => fields[k] + ' ' + show(v, k, data))
      .join(' · ')
  if (['status', 'mode', 'method', 'state'].includes(key)) return names[String(value)] ?? String(value)
  return fa(String(value))
}
