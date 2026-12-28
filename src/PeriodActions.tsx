import { useState } from 'react'
import { CalendarOff, Download, Ellipsis } from 'lucide-react'
import type { Data } from './model'
import { calendarFile } from './calendar-export'
import { schedule } from './domain'
import { Modal } from './UI'
import { DateField } from './DateField'
import { fa, addDays, shortDate } from './dates'
export function PeriodActions({
  data,
  start,
  end,
  save,
  busy,
  error,
  clear,
}: {
  data: Data
  start: string
  end: string
  save: (data: Data, msg: string) => Promise<boolean>
  busy: boolean
  error: string
  clear: () => void
}) {
  const [mode, setMode] = useState<'choose' | 'export' | 'cancel'>()
  const [from, setFrom] = useState(start)
  const [to, setTo] = useState(end)
  const [include, setInclude] = useState(false)
  const valid = to >= from && to <= addDays(from, 365)
  const rows = mode && valid ? schedule(data, from, to).filter((l) => l.status === 'planned') : []
  const names = new Map(data.students.map((s) => [s.id, s.name]))
  function download() {
    const file = new Blob([calendarFile(rows, include ? names : new Map())], {
      type: 'text/calendar;charset=utf-8',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = 'P10-' + from + '-' + to + '.ics'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    setMode(undefined)
  }
  async function cancel() {
    const ids = new Set(rows.map((l) => l.id))
    const saved = await save(
      {
        ...data,
        lessons: [
          ...data.lessons.filter((l) => !ids.has(l.id)),
          ...rows.map((l) => ({ ...l, status: 'cancelled' as const })),
        ],
      },
      fa(rows.length) + ' جلسه لغو شد',
    )
    if (saved) setMode(undefined)
  }
  return (
    <>
      <button
        className="icon"
        aria-label="گزینه‌های تقویم"
        title="خروجی و لغو گروهی"
        onClick={() => {
          setMode('choose')
          setFrom(start)
          setTo(end)
          setInclude(false)
        }}
      >
        <Ellipsis />
      </button>
      {mode && (
        <Modal
          title={
            mode === 'choose'
              ? 'گزینه‌های تقویم'
              : mode === 'export'
                ? 'خروجی تقویم'
                : 'لغو گروهی کلاس‌ها'
          }
          close={() => {
            setMode(undefined)
            clear()
          }}
          busy={busy}
          error={mode === 'cancel' ? error : ''}
        >
          {mode === 'choose' ? (
            <div className="stack">
              <button className="secondary" onClick={() => setMode('export')}>
                <Download />
                خروجی برای تقویم گوگل و اپل
              </button>
              <button
                className="secondary danger"
                onClick={() => {
                  setMode('cancel')
                  setTo(from)
                }}
              >
                <CalendarOff />
                لغو گروهی برای تعطیلات
              </button>
            </div>
          ) : (
            <div className="stack" inert={busy}>
              <DateField
                label="از تاریخ"
                value={from}
                onChange={(d) => {
                  if (to === from || d > to) setTo(d)
                  setFrom(d)
                }}
              />
              <DateField label="تا تاریخ" value={to} onChange={setTo} />
              {!valid ? (
                <p role="alert">بازه‌ای معتبر تا ۳۶۶ روز انتخاب کنید.</p>
              ) : (
                <strong>{fa(rows.length)} جلسه برنامه‌ریزی‌شده</strong>
              )}
              {mode === 'export' ? (
                <>
                  <small>
                    فایل ICS را در تقویم وارد کنید. تغییرات بعدی به‌صورت خودکار منتقل نمی‌شوند.
                  </small>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={include}
                      onChange={(e) => setInclude(e.target.checked)}
                    />
                    نام دانش‌آموزان در فایل قرار بگیرد
                  </label>
                  <button disabled={!rows.length} className="primary" onClick={download}>
                    دانلود فایل تقویم
                  </button>
                </>
              ) : (
                <>
                  <small>
                    جلسات برگزارشده تغییر نمی‌کنند. پیش‌پرداخت جلسات لغوشده برای کلاس بعد می‌ماند.
                  </small>
                  <div className="cancel-list">
                    {rows.map((l) => (
                      <div key={l.id}>
                        <bdi>{names.get(l.studentId)}</bdi>
                        <span>
                          {shortDate(l.date)}، {fa(l.time)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <button
                    disabled={!rows.length || busy}
                    className="primary destructive"
                    onClick={cancel}
                  >
                    تأیید لغو {fa(rows.length)} جلسه
                  </button>
                </>
              )}
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
