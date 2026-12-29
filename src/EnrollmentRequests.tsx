import { useEffect, useState } from 'react'
import { Phone, RefreshCw, Trash2 } from 'lucide-react'
import { fa, latin } from './dates'
import { Empty } from './UI'
import './enrollment-requests.css'

type RequestRow = { id: string; name: string; phone: string; course: string; createdAt: string }
type Props = { busy: boolean; setWait: (pending: boolean) => void }
const timestamp = new Intl.DateTimeFormat('fa-IR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Tehran',
})

function isRequest(row: RequestRow) {
  return (
    row &&
    [row.id, row.name, row.phone, row.course, row.createdAt].every(
      (value) => typeof value === 'string',
    ) &&
    Number.isFinite(Date.parse(row.createdAt))
  )
}

export function EnrollmentRequests({ busy, setWait }: Props) {
  const [rows, setRows] = useState<RequestRow[]>()
  const [revision, refresh] = useState(0)
  const [selected, select] = useState<string>()
  const [error, warn] = useState('')
  const [limit, setLimit] = useState(20)

  function failed(status: unknown) {
    if (status === 401 || status === 403) {
      select(undefined)
      setRows(undefined)
      warn('برای دسترسی به درخواست‌ها دوباره وارد پنل مدرس شوید.')
    } else {
      warn('ارتباط با سرور برقرار نشد. برای بررسی آخرین وضعیت، فهرست را تازه کنید.')
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    let active = true
    async function load() {
      try {
        const response = await fetch('/api/requests', { cache: 'no-store', signal: controller.signal })
        if (!response.ok) throw response.status
        const { requests } = await response.json()
        if (!Array.isArray(requests) || !requests.every(isRequest)) throw new Error()
        if (active) setRows(requests.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)))
      } catch (e) {
        if (active) failed(e)
      } finally {
        clearTimeout(timer)
      }
    }
    load()
    return () => {
      active = false
      controller.abort()
      clearTimeout(timer)
    }
  }, [revision])

  async function remove(id: string) {
    if (busy) return
    setWait(true)
    warn('')
    try {
      const response = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove', id }),
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) throw response.status
      setRows((list) => list?.filter((row) => row.id !== id))
      select(undefined)
    } catch (e) {
      failed(e)
    } finally {
      setWait(false)
    }
  }

  return (
    <div className="enrollment-requests">
      <div className="enrollment-summary">
        <strong role="status">{rows ? fa(rows.length) + ' درخواست' : !error && 'در حال دریافت…'}</strong>
        <button
          className="link"
          disabled={busy || (!rows && !error)}
          onClick={() => {
            select(undefined)
            warn('')
            setRows(undefined)
            setLimit(20)
            refresh((n) => n + 1)
          }}
        >
          <RefreshCw />
          تازه‌سازی
        </button>
      </div>
      <small>درخواست‌ها تا ۶۰ روز پس از ثبت در دسترس شما هستند.</small>
      {error && !selected && <p role="alert">{error}</p>}
      {rows?.length === 0 && <Empty>هنوز درخواستی برای بررسی ندارید.</Empty>}
      {rows?.slice(0, limit).map((row) => {
        const tel = latin(row.phone).replace(/[\s()-]/g, '')
        return (
          <article key={row.id}>
            <div className="enrollment-summary">
              <strong>
                <bdi>{row.name}</bdi>
              </strong>
              <small>
                <time dateTime={row.createdAt}>{timestamp.format(new Date(row.createdAt))}</time>
              </small>
            </div>
            <span>
              <bdi>{row.course}</bdi>
            </span>
            <div className="enrollment-summary">
              {/^\+?\d{7,15}$/.test(tel) ? (
                <a className="link" href={'tel:' + tel}>
                  <Phone />
                  <bdi dir="ltr">{fa(tel)}</bdi>
                </a>
              ) : (
                <bdi dir="ltr">{fa(row.phone)}</bdi>
              )}
              {selected !== row.id && (
                <button
                  className="icon danger"
                  disabled={busy}
                  aria-label={'حذف درخواست ' + row.name}
                  onClick={() => {
                    warn('')
                    select(row.id)
                  }}
                >
                  <Trash2 />
                </button>
              )}
            </div>
            {selected === row.id && (
              <div className="enrollment-confirm">
                <p>
                  درخواست <bdi>{row.name}</bdi> برای همیشه حذف شود؟
                </p>
                {error && <p role="alert">{error}</p>}
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    warn('')
                    select(undefined)
                  }}
                >
                  انصراف
                </button>
                <button className="primary destructive" disabled={busy} onClick={() => remove(row.id)}>
                  {busy ? 'در حال حذف…' : 'تأیید حذف'}
                </button>
              </div>
            )}
          </article>
        )
      })}
      {rows && rows.length > limit && (
        <button className="secondary" disabled={busy} onClick={() => setLimit((n) => n + 20)}>
          نمایش بیشتر
        </button>
      )}
    </div>
  )
}
