import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, CircleCheck, CircleOff, Copy, KeyRound, RefreshCw, ShieldCheck } from 'lucide-react'
import type { Student } from './model'
import { Modal, Person } from './UI'
import './student-access.css'

type Props = { student: Student; revision: string; close: () => void }
type Operation = 'status' | 'issue' | 'revoke'
type Access = { enabled: boolean; accessVersion: string; code?: string }

function CopyValue({
  title,
  value,
  secret = false,
}: {
  title: string
  value: string
  secret?: boolean
}) {
  const [copied, setCopied] = useState<'yes' | 'manual'>()
  useEffect(() => {
    if (copied !== 'yes') return
    const timer = window.setTimeout(() => setCopied(undefined), 3000)
    return () => clearTimeout(timer)
  }, [copied])
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied('yes')
    } catch {
      setCopied('manual')
    }
  }
  return (
    <div className={secret ? 'sa-value sa-code' : 'sa-value'}>
      <div className="sa-line">
        <strong>{title}</strong>
        <button className="link" type="button" onClick={copy} aria-live="polite">
          {copied === 'yes' ? (
            <>
              <Check aria-hidden />
              کپی شد
            </>
          ) : (
            <>
              <Copy aria-hidden />
              {secret ? 'کپی کد' : 'کپی لینک'}
            </>
          )}
        </button>
      </div>
      {secret ? <code dir="ltr">{value}</code> : <bdi dir="ltr">{value}</bdi>}
      {copied === 'manual' && <small role="status">برای کپی، متن بالا را انتخاب کنید.</small>}
      {secret && (
        <small>این کد فقط همین‌جا نمایش داده می‌شود. آن را خصوصی برای دانش‌آموز بفرستید.</small>
      )}
    </div>
  )
}

export function StudentAccess({ student, revision, close }: Props) {
  const [access, setAccess] = useState<Access>()
  const [busy, setBusy] = useState<Operation>()
  const [confirm, setConfirm] = useState<'issue' | 'revoke'>()
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)
  const active = useRef<AbortController | null>(null)
  const load = useCallback(
    async (operation: Operation, accessVersion?: string) => {
      if (active.current) return
      const request = new AbortController()
      active.current = request
      const timer = window.setTimeout(() => request.abort(), 15000)
      setBusy(operation)
      setConfirm(undefined)
      setAccess(undefined)
      setError('')
      setStale(false)
      try {
        const response = await fetch('/api/academy', {
          method: 'POST',
          cache: 'no-store',
          signal: request.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'studentAccess',
            studentId: student.id,
            revision,
            operation,
            accessVersion,
          }),
        })
        if (active.current !== request) return
        if (response.status === 409) {
          setStale(true)
          setError(
            'وضعیت دسترسی یا پرونده تغییر کرده است. صفحه را تازه کنید و دوباره وضعیت را بررسی کنید.',
          )
          return
        }
        if (response.status === 401) {
          setStale(true)
          setError('نشست شما تمام شده است. دوباره وارد حساب مدیر شوید.')
          return
        }
        if (response.status === 404) {
          setStale(true)
          setError('پروندهٔ فعالی روی سرور پیدا نشد. ابتدا وضعیت همگام‌سازی دانش‌آموز را بررسی کنید.')
          return
        }
        if (!response.ok) throw new Error()
        const result: Access = await response.json()
        if (
          typeof result.enabled !== 'boolean' ||
          typeof result.accessVersion !== 'string' ||
          (operation === 'issue' && !result.code)
        )
          throw new Error()
        // The code is available for this dialog only. Never write it to the shared profile or offline copy.
        if (active.current === request)
          setAccess({
            enabled: result.enabled,
            accessVersion: result.accessVersion,
            code: operation === 'issue' ? result.code : undefined,
          })
      } catch {
        if (active.current === request)
          setError(
            operation === 'status'
              ? 'وضعیت دسترسی دریافت نشد. اتصال اینترنت را بررسی کنید.'
              : 'نتیجهٔ درخواست مشخص نیست. پیش از هر تغییر، وضعیت دسترسی را بررسی کنید.',
          )
      } finally {
        clearTimeout(timer)
        if (active.current === request) {
          active.current = null
          setBusy(undefined)
        }
      }
    },
    [student.id, revision],
  )
  useEffect(() => {
    void load('status')
    return () => {
      active.current?.abort()
      active.current = null
    }
  }, [load])

  return (
    <Modal title="دسترسی دانش‌آموز" close={close} busy={!!busy && busy !== 'status'} error={error}>
      <div className="student-access stack">
        <div className="sa-line">
          <Person s={student} />
          {access && (
            <span className={access.enabled ? 'sa-state success' : 'sa-state muted'} role="status">
              {access.enabled ? <CircleCheck aria-hidden /> : <CircleOff aria-hidden />}
              {access.enabled ? 'فعال' : 'غیرفعال'}
            </span>
          )}
        </div>
        {busy && (
          <p className="muted" role="status">
            {busy === 'status' ? 'در حال بررسی دسترسی…' : 'در حال ثبت تغییرات…'}
          </p>
        )}
        {error && !stale && (
          <button className="secondary" onClick={() => void load('status')}>
            <RefreshCw aria-hidden />
            بررسی دوبارهٔ وضعیت
          </button>
        )}
        {access &&
          (confirm ? (
            <>
              <p role="status">
                {confirm === 'issue'
                  ? 'با صدور کد جدید، کد قبلی از اعتبار می‌افتد و دانش‌آموز باید در همهٔ دستگاه‌ها دوباره وارد شود.'
                  : 'کد ورود غیرفعال می‌شود و دسترسی دانش‌آموز در همهٔ دستگاه‌ها قطع خواهد شد. پرونده و سوابق او حفظ می‌شوند.'}
              </p>
              <div className="pair">
                <button className="secondary" onClick={() => setConfirm(undefined)}>
                  انصراف
                </button>
                <button
                  className={confirm === 'revoke' ? 'primary destructive' : 'primary'}
                  onClick={() => void load(confirm, access.accessVersion)}
                >
                  {confirm === 'issue' ? 'تأیید صدور کد' : 'تأیید لغو دسترسی'}
                </button>
              </div>
            </>
          ) : (
            <>
              {access.code && <CopyValue title="کد ورود دانش‌آموز" value={access.code} secret />}
              {access.enabled && (
                <CopyValue title="لینک ورود" value={new URL('/?view=student', location.origin).href} />
              )}
              <div className="sa-info">
                <ShieldCheck aria-hidden />
                <p>
                  دانش‌آموز می‌تواند برنامه و لینک کلاس‌ها، تکالیف، پیشرفت درسی، پرداخت‌ها و ماندهٔ حساب
                  خودش را ببیند. یادداشت‌های خصوصی شما نمایش داده نمی‌شوند.
                </p>
              </div>
              {access.enabled ? (
                <div className="pair">
                  <button className="secondary" onClick={() => setConfirm('issue')}>
                    <RefreshCw aria-hidden />
                    صدور کد جدید
                  </button>
                  <button className="secondary danger" onClick={() => setConfirm('revoke')}>
                    لغو دسترسی
                  </button>
                </div>
              ) : (
                <button className="primary" onClick={() => void load('issue', access.accessVersion)}>
                  <KeyRound aria-hidden />
                  فعال‌سازی پنل
                </button>
              )}
            </>
          ))}
      </div>
    </Modal>
  )
}
