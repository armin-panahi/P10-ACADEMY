import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, LockKeyhole, ArrowLeft } from 'lucide-react'
import { latin } from './dates'
import type { SecurityAction } from './Settings'
import type { Data } from './model'
import { Brand } from './UI'
const Panel = lazy(() => import('./Panel'))

type Snapshot = { data: Data; revision: string; twoFactor: boolean }
async function request(body?: object): Promise<Snapshot> {
  const response = await fetch('/api/academy', {
    cache: 'no-store',
    ...(body && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })
  if (!response.ok) {
    if (response.status === 403) throw (await response.json()).error
    throw response.status
  }
  return response.json()
}
function message(code: unknown) {
  switch (code) {
    case 400:
      return 'اطلاعات کامل نیست. فیلدها را بررسی کنید.'
    case 'wrong_code':
      return 'کد درست نیست یا استفاده شده است. کد بعدی را وارد کنید.'
    case 'wrong_password':
      return 'رمز ورود فعلی درست نیست.'
    case 401:
      return 'رمز عبور درست نیست.'
    case 409:
      return 'اطلاعات در دستگاه دیگری تغییر کرده است. صفحه را تازه کنید و دوباره تلاش کنید.'
    case 413:
      return 'حجم اطلاعات از ظرفیت ذخیره‌سازی بیشتر است.'
    case 429:
      return 'تعداد تلاش‌ها زیاد است. ده دقیقه دیگر دوباره امتحان کنید.'
    case 503:
      return 'سرویس ذخیره‌سازی یا تنظیمات ورود در دسترس نیست.'
    default:
      return 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.'
  }
}
export default function App() {
  const [state, setState] = useState<Snapshot | null>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState(false)
  const pending = useRef(false)
  const [factor, setFactor] = useState(false)
  useEffect(() => {
    let active = true
    request()
      .then((v) => {
        if (active) setState(v)
      })
      .catch((e) => {
        if (active) {
          setState(null)
          if (e !== 401) setError(message(e))
        }
      })
    return () => {
      active = false
    }
  }, [])
  async function send(action: 'login' | 'logout' | 'save' | SecurityAction, payload: object = {}) {
    if (pending.current) return false
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const next = await request({ action, ...payload })
      setState(action === 'logout' ? null : next)
      setShow(false)
      setFactor(false)
      return true
    } catch (e) {
      if (e === 428) {
        setFactor(true)
        return false
      }
      if (e === 401 && action !== 'login') {
        setState(null)
        setError('نشست شما تمام شد. دوباره وارد شوید.')
      } else setError(message(e))
      return false
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  if (state === undefined)
    return (
      <main className="center">
        <Brand />
      </main>
    )
  if (state)
    return (
      <Suspense
        fallback={
          <main className="center">
            <Brand />
          </main>
        }
      >
        <Panel
          twoFactor={state.twoFactor}
          secure={(action, payload) => send(action, { ...payload, revision: state.revision })}
          data={state.data}
          busy={busy}
          error={error}
          clear={() => setError('')}
          save={(data) => send('save', { data, revision: state.revision })}
          logout={() => send('logout')}
        />
      </Suspense>
    )
  return (
    <main className="center">
      <article className="login">
        <div className="art">
          <img src="/classroom.webp" alt="" />
        </div>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            const fields = new FormData(e.currentTarget)
            void send('login', {
              password: fields.get('password'),
              code: latin(String(fields.get('code') ?? '')),
            })
          }}
        >
          <Brand />
          <h1>ورود به پنل مدیریت</h1>
          <input hidden readOnly name="username" value="admin" autoComplete="username" />
          <div>
            <label htmlFor="password">رمز عبور</label>
            <div className="password">
              <LockKeyhole />
              <input
                id="password"
                dir="ltr"
                type={show ? 'text' : 'password'}
                required
                name="password"
                autoComplete="current-password"
              />
              <button
                type="button"
                className="icon"
                aria-label={show ? 'پنهان کردن رمز' : 'نمایش رمز'}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </div>
          {factor && (
            <label>
              کد ۶ رقمی برنامه رمزساز
              <input
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                minLength={6}
                maxLength={6}
                dir="ltr"
                autoFocus
                required
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? 'در حال ورود…' : 'ورود'}
            <ArrowLeft />
          </button>
        </form>
      </article>
    </main>
  )
}
