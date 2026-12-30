import { useEffect, useRef, useState } from 'react'
import { RefreshCw, Link2, Link2Off, KeyRound, X } from 'lucide-react'
import type { Student } from './model'
import { fa, latin } from './dates'
import './members-admin.css'

type Code = { phone: string; code: string; expires: number }
type Invite = { id: string; phone: string; created: number }
type User = { id: string; name: string; phone: string; studentId: string | null }
type Directory = { users: User[]; requests: Invite[]; manual: boolean }
type Confirm = { kind: 'issue' | 'dismiss' | 'link'; id: string; studentId?: string | null }
const date = new Intl.DateTimeFormat('fa-IR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Tehran',
})

async function request<T>(body: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/member', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    redirect: 'error',
    body: JSON.stringify(body),
    signal: signal || AbortSignal.timeout(15000),
  })
  if (!response.ok) {
    if (response.status === 401) throw new Error('برای مدیریت اعضا دوباره وارد پنل مدرس شوید.')
    if (response.status === 409)
      throw new Error(
        'درخواست منقضی شده یا این دانش‌آموز به یک حساب دیگر متصل است. فهرست را تازه کنید.',
      )
    throw new Error('درخواست انجام نشد. وضعیت اتصال را بررسی و فهرست را تازه کنید.')
  }
  return response.json()
}
export function MembersAdmin({
  students,
  setWait,
}: {
  students: Student[]
  setWait?: (hold: boolean) => void
}) {
  const [list, setList] = useState<Directory>()
  const [error, setError] = useState('')
  const [confirm, ask] = useState<Confirm>()
  const [code, reveal] = useState<Code>()
  const [busy, wait] = useState(true)
  const [query, filter] = useState('')
  const [refresh, reload] = useState(0)
  const [count, show] = useState(15)
  const [directory, view] = useState(false)
  const notice = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const abort = new AbortController()
    wait(true)
    setError('')
    request<Directory>(
      { action: 'manage' },
      AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
    )
      .then((data) => {
        if (abort.signal.aborted) return
        setList(data)
        if (!data.requests.length) view(true)
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setError('دریافت اعضا انجام نشد. ورود به حساب مدرس و اتصال را بررسی کنید.')
      })
      .finally(() => {
        if (!abort.signal.aborted) wait(false)
      })
    return () => abort.abort()
  }, [refresh])
  useEffect(() => {
    if (error || code) notice.current?.scrollIntoView({ block: 'nearest' })
    if (!code) return
    const timer = window.setTimeout(() => reveal(undefined), Math.max(0, code.expires - Date.now()))
    return () => window.clearTimeout(timer)
  }, [code, error])
  async function apply() {
    if (!confirm || busy) return
    wait(true)
    setWait?.(true)
    setError('')
    try {
      const answer = await request<Code>({
        action: confirm.kind,
        id: confirm.id,
        studentId: confirm.studentId,
        confirm: true,
      })
      ask(undefined)
      if (confirm.kind === 'issue') reveal(answer)
      reload((n) => n + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'درخواست انجام نشد.')
      wait(false)
    } finally {
      setWait?.(false)
    }
  }
  const users = (list?.users || []).filter((u) =>
    [u.name, u.phone].some((t) => t.includes(latin(query.trim()))),
  )
  const pending = (list?.requests || [])
    .slice()
    .reverse()
    .filter((u) => u.phone.includes(latin(query.trim())))
  const active = students.filter((s) => !s.archived)
  const selected = confirm?.studentId ? students.find((s) => s.id === confirm.studentId) : undefined
  const buttons = (text: string) => (
    <div className="member-confirm">
      <button className="secondary" disabled={busy} onClick={() => ask(undefined)}>
        انصراف
      </button>
      <button className="primary" disabled={busy || confirm?.studentId === ''} onClick={apply}>
        {text}
      </button>
    </div>
  )
  return (
    <div className="member-admin">
      <div ref={notice}>
        {error && <p role="alert">{error}</p>}
        {code && (
          <div className="member-otp" role="status">
            <b>
              کد یک‌بارمصرف برای <bdi dir="ltr">{code.phone}</bdi>
            </b>
            <code dir="ltr">{code.code}</code>
            <small>
              فقط از طریق همین شماره به صاحب آن اعلام کنید. اعتبار تا {date.format(code.expires)}{' '}
              است. با بستن پنجره نمایش دوباره ممکن نیست.
            </small>
            <button className="secondary" onClick={() => reveal(undefined)}>
              پنهان کردن کد
            </button>
          </div>
        )}
      </div>
      <div className="member-admin-tools">
        <strong>{list?.manual ? 'تحویل دستی کد ورود' : 'اعضای وب‌سایت'}</strong>
        <button
          className="link"
          disabled={busy}
          onClick={() => {
            ask(undefined)
            reload((n) => n + 1)
          }}
        >
          <RefreshCw />
          {busy ? 'در حال دریافت…' : 'تازه‌سازی'}
        </button>
      </div>
      {list && (
        <>
          <small>
            حساب عمومی از پروندهٔ آموزشی جداست. اتصال فقط برای شناسایی عضو در پنل مدرس است و به کاربر
            دسترسی خصوصی نمی‌دهد.
          </small>
          <div className="member-admin-switch">
            {[false, true].map((mode) => (
              <button
                key={String(mode)}
                disabled={busy}
                aria-pressed={directory === mode}
                onClick={() => {
                  view(mode)
                  filter('')
                  show(15)
                  ask(undefined)
                }}
              >
                {mode ? 'حساب‌ها' : 'درخواست کد'} (
                {fa(mode ? list.users.length : list.requests.length)})
              </button>
            ))}
          </div>
          <input
            type="search"
            aria-label="جست‌وجوی عضو"
            value={query}
            onChange={(event) => {
              filter(event.target.value)
              show(15)
              ask(undefined)
            }}
            placeholder={directory ? 'نام یا شماره همراه' : 'شماره همراه'}
          />
          {!directory &&
            pending.slice(0, count).map((row) => (
              <div key={row.id} className="member-admin-row">
                <bdi dir="ltr">{fa(row.phone)}</bdi>
                <small>{date.format(row.created)}</small>
                {confirm?.id === row.id ? (
                  <>
                    <p>
                      {confirm.kind === 'issue'
                        ? 'مالکیت همین شماره را بررسی کرده‌اید؟ کد ۵ دقیقه اعتبار دارد و فقط یک بار در این پنجره نمایش داده می‌شود.'
                        : 'این درخواست کد حذف شود؟'}
                    </p>
                    {buttons(confirm.kind === 'issue' ? 'تأیید و ساخت کد' : 'حذف درخواست')}
                  </>
                ) : (
                  <div className="member-confirm">
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => ask({ kind: 'dismiss', id: row.id })}
                    >
                      <X />
                      رد درخواست
                    </button>
                    {list.manual && (
                      <button
                        className="primary"
                        disabled={busy || !!code}
                        onClick={() => ask({ kind: 'issue', id: row.id })}
                      >
                        <KeyRound />
                        ساخت کد
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          {directory &&
            users.slice(0, count).map((user) => {
              const linked = students.find((s) => s.id === user.studentId)
              const editing = confirm?.id === user.id
              return (
                <div key={user.id} className="member-admin-row">
                  <b>{user.name || 'بدون نام'}</b>
                  <bdi dir="ltr">{fa(user.phone)}</bdi>
                  {linked && <small>پروندهٔ متصل به حساب {linked.name}</small>}
                  {editing ? (
                    <>
                      {!linked && (
                        <label>
                          پروندهٔ دانش‌آموز
                          <select
                            value={confirm.studentId || ''}
                            onChange={(e) => ask({ ...confirm, studentId: e.target.value })}
                          >
                            <option value="">انتخاب کنید</option>
                            {active.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} · {s.subject} · {fa(s.phone)}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {(linked || selected) && (
                        <p>
                          {linked
                            ? 'اتصال به پروندهٔ ' + linked.name + ' برداشته شود؟'
                            : 'هویت صاحب حساب و اجازهٔ اتصال به پروندهٔ ' +
                              selected?.name +
                              ' را تأیید می‌کنید؟'}
                        </p>
                      )}
                      {buttons(linked ? 'تأیید قطع اتصال' : 'تأیید اتصال')}
                    </>
                  ) : (
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() =>
                        ask({ kind: 'link', id: user.id, studentId: linked ? null : '' })
                      }
                    >
                      {linked ? (
                        <>
                          <Link2Off />
                          قطع اتصال
                        </>
                      ) : (
                        <>
                          <Link2 />
                          اتصال به پرونده
                        </>
                      )}
                    </button>
                  )}
                </div>
              )
            })}
          {!(directory ? users : pending).length && (
            <p>
              {query
                ? 'نتیجه‌ای پیدا نشد.'
                : directory
                  ? 'هنوز عضوی وارد نشده است.'
                  : 'درخواست کد جدیدی ندارید.'}
            </p>
          )}
          {(directory ? users : pending).length > count && (
            <button className="secondary" onClick={() => show((n) => n + 15)}>
              نمایش بیشتر
            </button>
          )}
        </>
      )}
    </div>
  )
}
