import { lazy, Suspense, useState } from 'react'
import { Eye, EyeOff, LockKeyhole, ArrowLeft, WifiOff, RefreshCw, GraduationCap, Home } from 'lucide-react'
import { latin } from './dates'
import { Brand } from './UI'
import { useAcademy } from './useAcademy'
import { InstallLink, savedTime } from './Pwa'

const Panel = lazy(() => import('./Panel'))
const StudentPortal = lazy(() => import('./StudentPortal'))

export default function App() {
  if (new URLSearchParams(location.search).get('view') === 'student')
    return (
      <Suspense
        fallback={
          <main className="center">
            <Brand />
          </main>
        }
      >
        <StudentPortal />
      </Suspense>
    )
  return <TeacherApp />
}

function TeacherApp() {
  const {
    state,
    freshLogin,
    device,
    busy,
    error,
    clear,
    factor,
    locked,
    unlock,
    login,
    save,
    logout,
    secure,
  } = useAcademy()
  const [show, setShow] = useState(false)
  const spinner = (
    <main className="center">
      <Brand />
    </main>
  )
  if (state === undefined) return spinner
  if (state && !locked)
    return (
      <Suspense fallback={spinner}>
        <Panel
          twoFactor={state.twoFactor}
          revision={state.revision}
          secure={secure}
          data={state.data}
          busy={busy}
          error={error}
          clear={clear}
          save={save}
          logout={() => {
            setShow(false)
            void logout()
          }}
          device={device}
        />
      </Suspense>
    )
  const { copy, disconnected } = device
  return (
    <main className="center">
      <article className="login">
        <div className="art">
          <img src="/classroom.webp" alt="" />
        </div>
        <div className="sign-in stack">
          <Brand />
          {locked && copy ? (
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault()
                void unlock(String(new FormData(event.currentTarget).get('unlock')))
              }}
            >
              <h1>باز کردن قفل برنامه</h1>
              <small>
                {disconnected ? 'آفلاین' : 'نسخهٔ رمزدار این دستگاه'} · {savedTime(copy.savedAt)}
              </small>
              {copy.pending && <div className="pwa-note">تغییرات ارسال‌نشده روی این دستگاه دارید.</div>}
              <label>
                رمز آفلاین
                <input
                  type="password"
                  dir="ltr"
                  name="unlock"
                  autoComplete="off"
                  required
                  minLength={12}
                />
              </label>
              {error && <p role="alert">{error}</p>}
              <button className="primary" disabled={busy}>
                <LockKeyhole />
                باز کردن قفل
              </button>
              {device.fault === 'device' ? (
                <button className="link" type="button" onClick={() => location.reload()}>
                  تازه‌سازی
                </button>
              ) : disconnected ? (
                <button className="link" type="button" disabled={busy} onClick={device.retry}>
                  بررسی اتصال
                </button>
              ) : (
                <button className="link" type="button" disabled={busy} onClick={() => logout(true)}>
                  خروج از حساب و حفظ نسخهٔ آفلاین
                </button>
              )}
              {!disconnected && !freshLogin && (
                <small>
                  اگر رمز آفلاین را فراموش کرده‌اید، خارج شوید و با حساب مدیر وارد شوید تا امکان حذف نسخهٔ
                  محلی نمایش داده شود.
                </small>
              )}
              {!disconnected && state && freshLogin && (
                <button
                  className="link danger"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        'نسخهٔ آفلاین و همهٔ تغییرات ارسال‌نشدهٔ این دستگاه حذف می‌شوند. فقط اطلاعات سرور باقی می‌ماند. ادامه می‌دهید؟',
                      )
                    )
                      void device.disable()
                  }}
                >
                  حذف نسخهٔ آفلاین و استفاده از سرور
                </button>
              )}
            </form>
          ) : disconnected ? (
            <div className="stack">
              <h1>اتصال به سرور برقرار نیست</h1>
              <div className="pwa-note">
                <WifiOff />
                <span>
                  {device.storageFailed
                    ? 'حافظهٔ آفلاین دستگاه در دسترس نیست.'
                    : 'نسخهٔ آفلاین روی این دستگاه فعال نیست.'}
                </span>
              </div>
              <small>
                بعد از اتصال، از تنظیمات پنل می‌توانید دسترسی آفلاین را با رمز جداگانه فعال کنید.
              </small>
              {error && <p role="alert">{error}</p>}
              <button className="primary" disabled={busy} onClick={device.retry}>
                <RefreshCw />
                {busy ? 'در حال بررسی…' : 'تلاش دوباره'}
              </button>
            </div>
          ) : (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                setShow(false)
                const fields = new FormData(e.currentTarget)
                void login(String(fields.get('password')), latin(String(fields.get('code') ?? '')))
              }}
            >
              <h1>ورود به پنل مدیریت</h1>
              {device.storageFailed && (
                <p role="alert">
                  خواندن حافظهٔ دستگاه ممکن نشد. برای تلاش دوباره صفحه را تازه کنید یا با رمز مدیر فقط از
                  سرور استفاده کنید.
                </p>
              )}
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
              <button className="primary" disabled={busy || device.disconnected}>
                {busy ? 'در حال ورود…' : 'ورود'}
                <ArrowLeft />
              </button>
            </form>
          )}
          <a className="link student-entry" href="/?view=student">
            <GraduationCap /> ورود به پنل دانش‌آموز
          </a>
          <a className="link" href="/#top">
            <Home /> صفحهٔ اصلی آکادمی
          </a>
          <InstallLink busy={busy} />
        </div>
      </article>
    </main>
  )
}
