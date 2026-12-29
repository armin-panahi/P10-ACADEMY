import { useState, useEffect } from 'react'
import { ArrowRight, ChevronLeft, History, RotateCcw } from 'lucide-react'
import type { Data } from './model'
import { fields, show } from './change-values'
import { recoverItem, restoreStudent, type Entry, type Backup, type Scope } from './recovery'
import { statusLabel, account } from './domain'
import { fa, fullDate, money } from './dates'
import { validData } from '../server/validate.mjs'
import { PaymentImpact } from './PaymentHistory'
import { Modal, Empty } from './UI'
import './recovery.css'

const tabs = { backups: 'نسخه‌ها', history: 'تغییرات', trash: 'سطل زباله' }
type Section = keyof typeof tabs
type Page = { items: (Entry | Backup)[]; next: number | null; total: number }
const stamp = (iso: string) =>
  new Date(iso).toLocaleString('fa-IR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Tehran',
  })
function summary(e: Entry) {
  const v = e.before ?? e.after
  if (!v) return ''
  if ('name' in v) return v.name
  return (
    fullDate(v.date) +
    ' · ' +
    ('amount' in v
      ? (v.refundOf ? 'بازپرداخت · ' : '') + money(v.amount)
      : fa(v.time) + ' · ' + statusLabel[v.status])
  )
}
function Changes({ entry: e, data }: { entry: Entry; data: Data }) {
  const before = { ...e.before } as Record<string, unknown>,
    after = { ...e.after } as Record<string, unknown>
  return (
    <div className="vault-changes">
      {Object.entries(fields)
        .filter(([k]) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
        .map(([k, title]) => (
          <div key={k}>
            <b>{title}</b>
            {e.before && <small>قبل · {show(before[k], k, data)}</small>}
            {e.after && <small>بعد · {show(after[k], k, data)}</small>}
          </div>
        ))}
    </div>
  )
}

async function request(revision: string, params: object, signal?: AbortSignal) {
  const response = await fetch('/api/academy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    signal,
    body: JSON.stringify({ action: 'vault', revision, ...params }),
  })
  if (!response.ok)
    throw new Error(
      response.status === 409
        ? 'نسخهٔ جدیدتری وجود دارد. پنل را تازه کنید.'
        : 'سوابق دریافت نشد. اتصال و ورود به پنل را بررسی کنید.',
    )
  return response.json()
}
export function RecoveryCenter({
  data,
  revision,
  close,
  back,
  save,
  busy,
  error,
  blocked,
}: {
  data: Data
  revision: string
  close: () => void
  back: () => void
  save: (next: Data) => void
  busy: boolean
  error: string
  blocked: boolean
}) {
  const [section, choose] = useState<Section>('backups')
  const [offset, move] = useState(0)
  const [page, setPage] = useState<Page>()
  const [issue, warn] = useState('')
  const [loading, setLoading] = useState(false)
  const [snap, setSnap] = useState<{ data: Data; at: string }>()
  const [selected, select] = useState('')
  const [scope, setScope] = useState<Scope>('student')
  const [preview, review] = useState<{ next: Data; id: string; description: string }>()
  useEffect(() => {
    setPage(undefined)
    setSnap(undefined)
    review(undefined)
    warn('')
    if (blocked) return
    const c = new AbortController()
    request(revision, { section, offset }, c.signal)
      .then((result) => {
        if (!c.signal.aborted) setPage(result)
      })
      .catch((e) => {
        if (!c.signal.aborted) warn(e.message)
      })
    return () => c.abort()
  }, [section, offset, revision, blocked])
  async function open(id: string) {
    warn('')
    setLoading(true)
    try {
      const result = await request(revision, { section: 'snapshot', id })
      if (!validData(result.data)) throw new Error('نسخهٔ انتخابی معتبر نیست.')
      setSnap(result)
      select('')
      setScope('student')
    } catch (e) {
      warn((e as Error).message)
    } finally {
      setLoading(false)
    }
  }
  const owner = (id: string) => data.students.find((s) => s.id === id)
  function prepare(e?: Entry) {
    warn('')
    try {
      if (e) review({ next: recoverItem(data, e), id: e.studentId, description: summary(e) })
      else if (snap)
        review({
          next: restoreStudent(data, snap.data, selected, scope),
          id: selected,
          description: 'نسخهٔ ' + stamp(snap.at),
        })
    } catch (err) {
      warn((err as Error).message)
    }
  }
  const before = preview && account(data, preview.id),
    after = preview && account(preview.next, preview.id)
  const count = (d: Data, id: string) =>
    fa(d.lessons.filter((l) => l.studentId === id).length) +
    ' جلسه و ' +
    fa(d.payments.filter((p) => p.studentId === id).length) +
    ' تراکنش'
  return (
    <Modal
      title={preview ? 'بررسی بازیابی' : snap ? 'بازیابی انتخابی' : 'سوابق و بازیابی'}
      close={close}
      error={error || issue}
      busy={busy || loading}
    >
      <div className="vault stack">
        {blocked ? (
          <p>برای مشاهدهٔ سوابق سرور، ابتدا به اینترنت وصل شوید و تغییرات محلی را همگام کنید.</p>
        ) : preview && before && after ? (
          <>
            <strong>
              {owner(preview.id)?.name} · {preview.description}
            </strong>
            <p>
              {snap
                ? 'اطلاعات انتخابی همین دانش‌آموز با نسخهٔ قبلی جایگزین می‌شود. وضعیت بایگانی و سایر پرونده‌ها تغییر نمی‌کنند.'
                : 'این مورد به پرونده برمی‌گردد و حساب دوباره محاسبه می‌شود.'}
            </p>
            <div className="lesson-overview">
              <span>قبل · {count(data, preview.id)}</span>
              <span>بعد · {count(preview.next, preview.id)}</span>
            </div>
            <PaymentImpact before={before} after={after} />
            <button className="primary" disabled={busy} onClick={() => save(preview.next)}>
              <RotateCcw />
              تأیید بازیابی
            </button>
            <button className="secondary" disabled={busy} onClick={() => review(undefined)}>
              انصراف
            </button>
          </>
        ) : snap ? (
          <>
            <button
              className="link"
              onClick={() => {
                setSnap(undefined)
                warn('')
              }}
            >
              <ArrowRight />
              نسخه‌ها
            </button>
            <b>{stamp(snap.at)}</b>
            <label>
              پروندهٔ دانش‌آموز
              <select value={selected} onChange={(e) => select(e.target.value)}>
                <option value="">انتخاب دانش‌آموز</option>
                {snap.data.students
                  .filter((s) => owner(s.id))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </label>
            {selected && (
              <>
                <small>{count(snap.data, selected)}</small>
                <label>
                  بخش قابل بازیابی
                  <select value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
                    <option value="student">کل این پرونده</option>
                    <option value="profile">مشخصات، برنامه و مسیر آموزشی</option>
                    <option value="activity">جلسات و پرداخت‌ها</option>
                  </select>
                </label>
                <button className="primary" onClick={() => prepare()}>
                  بررسی بازیابی
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <button className="link" onClick={back}>
              <ArrowRight />
              تنظیمات
            </button>
            <div className="segments tabs">
              {(Object.keys(tabs) as Section[]).map((key) => (
                <button
                  key={key}
                  aria-pressed={section === key}
                  disabled={loading}
                  onClick={() => {
                    choose(key)
                    move(0)
                  }}
                >
                  {tabs[key]}
                </button>
              ))}
            </div>
            <small>
              {section === 'trash'
                ? 'جلسات و پرداخت‌های حذف‌شده تا ۳۰ روز قابل بازگردانی‌اند.'
                : section === 'backups'
                  ? 'نسخه‌های خودکار پرونده‌ها هنگام ذخیره روی سرور ایجاد می‌شوند. فایل‌های دوره‌ها و اطلاعات ورود جدا هستند.'
                  : 'ثبت، ویرایش و حذف در ۳۰ روز اخیر. برای دیدن مقدار قبلی و جدید هر بخش، ردیف را باز کنید.'}
            </small>
            {!page && !issue && <p role="status">در حال دریافت سوابق…</p>}
            {page &&
              (!page.items.length ? (
                <Empty>هنوز موردی در این بخش نیست.</Empty>
              ) : (
                <div>
                  {page.items.map((v) =>
                    'students' in v ? (
                      <button className="row" key={v.id} disabled={loading} onClick={() => open(v.id)}>
                        <span>
                          <b>{stamp(v.at)}</b>
                          <small>
                            {fa(v.students)} پرونده · {fa(v.lessons)} جلسه · {fa(v.payments)} تراکنش
                          </small>
                        </span>
                        <ChevronLeft />
                      </button>
                    ) : (
                      <details key={v.id}>
                        <summary>
                          <History />
                          <span>
                            <b>
                              {owner(v.studentId)?.name ?? 'پروندهٔ پیشین'} ·{' '}
                              {{ create: 'ثبت', edit: 'ویرایش', delete: 'حذف' }[v.action]}{' '}
                              {{ lesson: 'جلسه', payment: 'پرداخت', student: 'پرونده' }[v.kind]}
                            </b>
                            <small>{summary(v)}</small>
                            <small>{stamp(v.at)}</small>
                          </span>
                        </summary>
                        <Changes entry={v} data={data} />
                        {section === 'trash' && (
                          <>
                            {v.expiresAt && <small>مهلت بازیابی تا {stamp(v.expiresAt)}</small>}
                            <button type="button" className="secondary" onClick={() => prepare(v)}>
                              <RotateCcw />
                              بازگرداندن {v.kind === 'lesson' ? 'جلسه' : 'پرداخت'}
                            </button>
                          </>
                        )}
                      </details>
                    ),
                  )}
                  <div className="vault-pages">
                    {offset > 0 && (
                      <button className="link" onClick={() => move(Math.max(0, offset - 20))}>
                        جدیدتر
                      </button>
                    )}
                    <small>
                      {fa(offset + 1)} تا {fa(offset + page.items.length)} از {fa(page.total)}
                    </small>
                    {page.next !== null && (
                      <button className="link" onClick={() => move(page.next!)}>
                        قدیمی‌تر
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </>
        )}
      </div>
    </Modal>
  )
}
