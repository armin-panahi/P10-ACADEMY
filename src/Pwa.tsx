import { useState } from 'react'
import {
  ArrowDownToLine,
  CheckCircle2,
  CloudOff,
  CloudUpload,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from 'lucide-react'
import { applyUpdate, checkUpdate, installApp, usePwa } from './install'
import type { Device } from './useAcademy'
import { Modal } from './UI'

export function savedTime(value: number) {
  return new Date(value).toLocaleString('fa-IR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Tehran',
  })
}

function Update({ busy }: { busy: boolean }) {
  const { waiting, applying, online } = usePwa()
  if (!waiting) return null
  return (
    <div className="pwa-note" role="status">
      <RefreshCw />
      <span>نسخهٔ جدید آماده است.</span>
      <button className="link" disabled={!online || busy || applying} onClick={applyUpdate}>
        {applying ? 'در حال به‌روزرسانی…' : 'به‌روزرسانی'}
      </button>
    </div>
  )
}

export function InstallGuide({ busy = false }: { busy?: boolean }) {
  const { installed, canInstall, ready, waiting, online, failed } = usePwa()
  const [message, setMessage] = useState('')
  const [working, setWorking] = useState(false)
  const ua = navigator.userAgent
  const ios =
    /iPad|iPhone|iPod/.test(ua) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)
  const android = /Android/.test(ua)
  const macSafari = /Mac/.test(ua) && /Safari/.test(ua) && !/Chrom/.test(ua)
  async function act(install: boolean) {
    setWorking(true)
    try {
      if (install) {
        const outcome = await installApp()
        setMessage(
          outcome === 'accepted'
            ? 'درخواست نصب پذیرفته شد.'
            : 'نصب انجام نشد. از منوی مرورگر هم می‌توانید نصب کنید.',
        )
      } else {
        const pending = await checkUpdate()
        setMessage(pending ? 'در حال دریافت نسخهٔ جدید…' : 'برنامه به‌روز است.')
      }
    } catch {
      setMessage('درخواست انجام نشد. اتصال و تنظیمات مرورگر را بررسی کنید.')
    } finally {
      setWorking(false)
    }
  }
  return (
    <div className="stack pwa-guide">
      <div className="pwa-title">
        <img src="/apple-touch-icon.png" width="56" height="56" alt="" />
        <div>
          <strong dir="ltr">P10 Academy</strong>
          <small>{installed ? 'نصب‌شده روی این دستگاه' : 'دسترسی مستقیم از صفحهٔ اصلی'}</small>
        </div>
      </div>
      {import.meta.env.DEV && ['127.0.0.1', 'localhost'].includes(location.hostname) ? (
        <>
          <p>برای نصب و استفادهٔ آفلاین روی این رایانه، نسخهٔ محلی برنامه را باز کنید.</p>
          <a className="link" href="http://127.0.0.1:4174/">
            باز کردن نسخهٔ قابل نصب
          </a>
        </>
      ) : (
        !installed &&
        (!window.isSecureContext ? (
          <p>برای نصب، نشانی امن برنامه را با HTTPS باز کنید.</p>
        ) : (
          <>
            {canInstall && (
              <button className="primary" type="button" disabled={working} onClick={() => act(true)}>
                <ArrowDownToLine />
                نصب برنامه
              </button>
            )}
            {ios ? (
              <ol>
                <li>صفحه را در Safari باز کنید و «اشتراک‌گذاری» را بزنید.</li>
                <li>«افزودن به صفحهٔ اصلی» (Add to Home Screen) را انتخاب کنید.</li>
                <li>در صورت نمایش، «باز کردن به‌عنوان برنامهٔ وب» را روشن کنید و «افزودن» را بزنید.</li>
              </ol>
            ) : android ? (
              <p>در Chrome از منوی سه‌نقطه، «افزودن به صفحهٔ اصلی» و سپس «نصب» را انتخاب کنید.</p>
            ) : macSafari ? (
              <p>از منوی File در Safari، گزینهٔ Add to Dock را انتخاب کنید.</p>
            ) : (
              <p>
                در Chrome یا Edge نماد نصب کنار نوار آدرس یا گزینهٔ نصب برنامه در منوی مرورگر را بزنید.
              </p>
            )}
          </>
        ))
      )}
      <small>
        برای دسترسی به پرونده‌ها بدون اینترنت، پس از ورود در همین برنامه «دسترسی آفلاین» را فعال کنید.
      </small>
      {ready && (
        <div className="pwa-check">
          <CheckCircle2 />
          فایل‌های برنامه برای اجرای آفلاین آماده‌اند.
        </div>
      )}
      {failed && (
        <small role="alert">
          آماده‌سازی برنامه کامل نشد. اتصال و فضای دستگاه را بررسی کنید و صفحه را تازه کنید.
        </small>
      )}
      {waiting ? (
        <Update busy={busy} />
      ) : (
        ready && (
          <button
            type="button"
            className="secondary"
            disabled={!online || working || busy}
            onClick={() => act(false)}
          >
            <RefreshCw />
            بررسی به‌روزرسانی
          </button>
        )
      )}
      {message && !waiting && <small role="status">{message}</small>}
    </div>
  )
}

export function InstallLink({ busy }: { busy: boolean }) {
  const [open, setOpen] = useState(false)
  const pwa = usePwa()
  return (
    <>
      {!pwa.installed && (
        <button type="button" className="link" onClick={() => setOpen(true)}>
          <Smartphone />
          نصب روی دستگاه
        </button>
      )}
      <Update busy={busy} />
      {open && (
        <Modal title="نصب روی دستگاه" busy={false} close={() => setOpen(false)} error="">
          <InstallGuide />
        </Modal>
      )}
    </>
  )
}

export function SyncStatus({ device, details }: { device: Device; details: () => void }) {
  const { busy, disconnected, fault, copy, retry } = device
  const conflict = fault === 'conflict'
  const reload = fault === 'stale' || fault === 'device'
  if (!reload && !conflict && !disconnected && !copy?.pending) return <Update busy={busy} />
  return (
    <div className="pwa-note" role="status">
      {disconnected ? <WifiOff /> : <CloudUpload />}
      <span>
        {conflict
          ? 'تغییرات این دستگاه و سرور متفاوت‌اند. نسخهٔ محلی حفظ شده است.'
          : reload
            ? 'اطلاعات در پنجره یا دستگاه دیگری تغییر کرده است.'
            : disconnected
              ? copy
                ? copy.pending
                  ? 'آفلاین · تغییرات فقط روی این دستگاه ذخیره شده‌اند.'
                  : 'آفلاین · تغییرات روی این دستگاه ذخیره می‌شوند.'
                : 'اتصال قطع است. ذخیرهٔ تغییرات به اتصال نیاز دارد.'
              : 'تغییرات در انتظار همگام‌سازی'}
      </span>
      <button
        className="link"
        disabled={busy}
        onClick={conflict ? details : reload ? () => location.reload() : retry}
      >
        {conflict ? 'بررسی' : reload ? 'تازه‌سازی' : disconnected ? 'تلاش دوباره' : 'همگام‌سازی'}
      </button>
    </div>
  )
}

export function OfflineSettings({ device, backup }: { device: Device; backup: () => void }) {
  const { ready, failed } = usePwa()
  const { copy, enable, disable, busy, disconnected, fault, storageFailed } = device
  const [problem, setProblem] = useState('')
  if (storageFailed || !window.isSecureContext || !('indexedDB' in window))
    return (
      <p>
        ذخیرهٔ امن در دسترس نیست. از یک مرورگر به‌روز و نشانی امن استفاده کنید و مجوز ذخیره‌سازی سایت را
        بررسی کنید.
      </p>
    )
  if (!copy)
    return (
      <form
        className="stack pwa-guide"
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          const password = String(form.get('localPassword'))
          if (!password.trim() || password !== form.get('repeat'))
            return setProblem('رمز و تکرار آن را بررسی کنید.')
          setProblem('')
          void enable(password)
        }}
      >
        <div className="pwa-note">
          <ShieldCheck />
          <span>فقط روی دستگاه شخصی فعال کنید.</span>
        </div>
        <p>
          یک نسخهٔ رمزدار از پرونده‌ها روی این دستگاه می‌ماند. برای باز کردن دوبارهٔ پنل به این رمز نیاز
          دارید. در حالت آفلاین این رمز به‌تنهایی دسترسی می‌دهد.
        </p>
        <small>
          تغییرات پس از اتصال، با نشست معتبر همگام می‌شوند. پاک کردن داده‌های مرورگر می‌تواند تغییرات
          ارسال‌نشده را حذف کند.
        </small>
        {!ready && (
          <p role="status">
            {failed
              ? 'فایل‌های آفلاین آماده نشدند. صفحه را تازه کنید.'
              : 'ابتدا نسخهٔ نصب‌پذیر را آنلاین باز کنید تا فایل‌های برنامه آماده شوند.'}
          </p>
        )}
        <label>
          رمز مستقل آفلاین (حداقل ۱۲ کاراکتر)
          <input
            type="password"
            dir="ltr"
            name="localPassword"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
          />
        </label>
        <label>
          تکرار رمز آفلاین
          <input type="password" dir="ltr" name="repeat" autoComplete="new-password" required />
        </label>
        {problem && <p role="alert">{problem}</p>}
        <button className="primary" disabled={busy || !ready || disconnected || !!fault}>
          <CloudOff />
          فعال‌سازی دسترسی آفلاین
        </button>
      </form>
    )
  return (
    <div className="stack pwa-guide">
      <div className="pwa-check">
        <ShieldCheck />
        نسخهٔ رمزدار روی این دستگاه فعال است.
      </div>
      <small>آخرین ذخیرهٔ محلی · {savedTime(copy.savedAt)}</small>
      {fault === 'conflict' ? (
        <>
          <p>
            پیش از همگام‌سازی، اطلاعات سرور تغییر کرده است. برای حفظ تغییرات این دستگاه، ابتدا از همین
            نسخه فایل پشتیبان بگیرید. می‌توانید تغییرات را بعداً به‌صورت دستی وارد کنید.
          </p>
          <button className="primary" disabled={busy} onClick={backup}>
            پشتیبان‌گیری از نسخهٔ این دستگاه
          </button>
          <button
            className="secondary danger"
            disabled={busy || disconnected}
            onClick={() => {
              if (
                confirm('تغییرات ارسال‌نشدهٔ این دستگاه حذف و نسخهٔ سرور جایگزین می‌شود. ادامه می‌دهید؟')
              )
                void device.adoptServer()
            }}
          >
            کنار گذاشتن تغییرات محلی و دریافت نسخهٔ سرور
          </button>
        </>
      ) : (
        <>
          <p>
            {copy.pending
              ? 'هنوز همهٔ تغییرات به سرور نرسیده‌اند.'
              : 'نسخهٔ محلی همگام است. خروج از حساب، نسخهٔ محلی را حذف می‌کند.'}
          </p>
          {copy.pending && (
            <button className="primary" disabled={busy} onClick={device.retry}>
              همگام‌سازی
            </button>
          )}
          <button className="secondary" disabled={busy} onClick={device.lock}>
            قفل برنامه
          </button>
          <button
            className="secondary danger"
            disabled={busy || copy.pending}
            onClick={() => {
              if (confirm('نسخهٔ آفلاین از این دستگاه حذف شود؟ اطلاعات سرور باقی می‌ماند.'))
                void disable()
            }}
          >
            حذف نسخهٔ آفلاین
          </button>
        </>
      )}
    </div>
  )
}
