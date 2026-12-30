import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Globe2,
  Users,
  ChartNoAxesCombined,
  LockKeyhole,
  Download,
  FileUp,
  FolderSync,
  History,
  Inbox,
  MonitorOff,
  ShieldCheck,
  Sun,
  Moon,
  Bell,
  LayoutDashboard,
  Smartphone,
  CloudOff,
  ChevronLeft,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Secret, TOTP } from 'otpauth'
import { Modal } from './UI'
import { fa, latin, today } from './dates'
import { backupKey, encryptBackup, readBackup, type BackupKey } from './backup'
import type { Data } from './model'
import { requestReminder, reminderPreference } from './reminders'
import { setTheme, usePwa } from './install'
import { OfflineSettings, InstallGuide } from './Pwa'
import { OfflineComparison } from './OfflineComparison'
import { EnrollmentRequests } from './EnrollmentRequests'
import { SiteManager } from './SiteManager'
import { MembersAdmin } from './MembersAdmin'
import { SiteStats } from './SiteStats'
import type { Device } from './useAcademy'

export type SecurityAction = 'password' | 'revoke' | 'restore' | 'enable2fa' | 'disable2fa'
export type SecurityProps = {
  twoFactor: boolean
  secure: (action: SecurityAction, payload: object) => Promise<boolean>
}
type Auto = { dir: FileSystemDirectoryHandle; key: BackupKey; session: string }
type Mode =
  | 'main'
  | SecurityAction
  | 'download'
  | 'auto'
  | 'install'
  | 'offline'
  | 'requests'
  | 'website'
  | 'members'
  | 'traffic'
type Props = SecurityProps & {
  device: Device
  startOffline: boolean
  recovery: () => void
  data: Data
  busy: boolean
  error: string
  close: () => void
  clear: () => void
  auto?: Auto
  setAuto: (v?: Auto) => void
  success: (msg: string, restored?: boolean) => void
}

export function useAutoBackup(data: Data) {
  const [auto, setAuto] = useState<Auto>()
  const [warning, warn] = useState('')
  const queue = useRef(Promise.resolve())
  useEffect(() => {
    if (!auto) return
    warn('')
    const name = 'P10-' + today() + '-' + auto.session + '.p10'
    queue.current = queue.current
      .then(async () => {
        const file = await auto.dir.getFileHandle(name, { create: true })
        const content = await encryptBackup(data, auto.key)
        const writer = await file.createWritable()
        await writer.write(content)
        await writer.close()
        warn('')
      })
      .catch(() => {
        warn('ذخیره خودکار در پوشه انجام نشد. در تنظیمات دوباره پوشه را انتخاب کنید.')
        setAuto(undefined)
      })
  }, [auto, data])
  return { auto, setAuto, warning }
}
const titles = {
  main: 'تنظیمات',
  website: 'مدیریت وب‌سایت',
  members: 'حساب‌های عمومی',
  traffic: 'آمار وب‌سایت',
  password: 'تغییر رمز عبور',
  revoke: 'خروج از دستگاه‌های دیگر',
  enable2fa: 'فعال‌سازی ورود دومرحله‌ای',
  disable2fa: 'غیرفعال‌سازی ورود دومرحله‌ای',
  restore: 'بازیابی اطلاعات',
  download: 'دانلود نسخه پشتیبان',
  auto: 'پشتیبان‌گیری خودکار',
  install: 'نصب و به‌روزرسانی',
  offline: 'دسترسی آفلاین',
  requests: 'درخواست‌های عضویت',
}
const picker = (
  window as Window & {
    showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>
  }
).showDirectoryPicker
export function Settings({
  recovery,
  device,
  startOffline,
  data,
  secure,
  twoFactor,
  auto,
  setAuto,
  error,
  busy,
  close,
  clear,
  success,
}: Props) {
  const [dirty, onDirty] = useState(false)
  const canLeave = () =>
    !dirty || window.confirm('تغییرات وب‌سایت هنوز ذخیره نشده. بدون ذخیره خارج می‌شوید؟')
  const [mode, setMode] = useState<Mode>(startOffline ? 'offline' : 'main')
  const pwa = usePwa()
  const [problem, setProblem] = useState('')
  const [wait, setWait] = useState(false)
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof readBackup>>>()
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const [lead, setLead] = useState(reminderPreference())
  const [otp, setOtp] = useState<TOTP>()
  function go(m: Mode) {
    if (!canLeave()) return
    onDirty(false)
    clear()
    setProblem('')
    setPreview(undefined)
    setOtp(
      m === 'enable2fa'
        ? new TOTP({ issuer: 'P10 Academy', label: 'admin', secret: new Secret({ size: 20 }) })
        : undefined,
    )
    setMode(m)
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (
      mode === 'main' ||
      mode === 'install' ||
      mode === 'offline' ||
      mode === 'requests' ||
      mode === 'website' ||
      mode === 'members' ||
      mode === 'traffic'
    )
      return
    const form = new FormData(e.currentTarget)
    const field = (n: string) => String(form.get(n) ?? '')
    clear()
    setProblem('')
    setWait(true)
    try {
      const password = field('backup')
      if ((mode === 'download' || mode === 'auto') && password !== field('repeat'))
        throw new Error('تکرار رمز یکسان نیست.')
      if (mode === 'auto' && picker) {
        const dir = await picker.call(window, { mode: 'readwrite' })
        const key = await backupKey(password)
        setAuto({ dir, key, session: crypto.randomUUID().slice(0, 8) })
        success('ذخیره خودکار در این نشست فعال شد')
      } else if (mode === 'download') {
        const file = await encryptBackup(data, await backupKey(password))
        const a = document.createElement('a')
        a.href = URL.createObjectURL(file)
        a.download = 'P10-' + today() + '.p10'
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 30000)
        success('فایل پشتیبان ساخته شد')
      } else if (mode === 'restore' && !preview) {
        const file = form.get('file')
        if (!(file instanceof File)) throw new Error('فایل پشتیبان را انتخاب کنید.')
        setPreview(await readBackup(file, password))
      } else if (mode !== 'auto') {
        if (
          mode === 'password' &&
          (field('newPassword') === field('currentPassword') || !field('newPassword').trim())
        )
          throw new Error('رمز جدید باید با رمز فعلی متفاوت باشد و تنها فاصله نباشد.')
        if (mode === 'password' && field('newPassword') !== field('repeat'))
          throw new Error('تکرار رمز یکسان نیست.')
        const payload = {
          currentPassword: field('currentPassword'),
          newPassword: mode === 'password' ? field('newPassword') : undefined,
          secret: otp?.secret.base32,
          code: latin(field('code')),
          data: preview?.data,
        }
        if (await secure(mode, payload)) {
          if (mode === 'restore' && auto) setAuto({ ...auto, session: crypto.randomUUID().slice(0, 8) })
          success(
            mode === 'restore'
              ? 'اطلاعات بازیابی شد'
              : mode === 'revoke'
                ? 'نشست‌های دیگر بسته شد'
                : 'تنظیمات امنیتی ذخیره شد',
            mode === 'restore',
          )
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError')
        setProblem(err.name === 'Error' ? err.message : 'عملیات انجام نشد. دسترسی فایل را بررسی کنید.')
    } finally {
      setWait(false)
    }
  }
  function passwordField(title: string, name: string) {
    return (
      <label key={name}>
        {title}
        <input
          type="password"
          dir="ltr"
          name={name}
          required
          minLength={name === 'currentPassword' ? 1 : 12}
          maxLength={name === 'currentPassword' ? 1024 : 128}
          autoComplete={name === 'currentPassword' ? 'current-password' : 'new-password'}
        />
      </label>
    )
  }
  function item(m: Mode, Icon: typeof Download, suffix?: string) {
    return (
      <button
        className="option"
        disabled={device.disconnected && ['website', 'members', 'traffic'].includes(m)}
        onClick={() => go(m)}
      >
        <Icon />
        <span>{titles[m]}</span>
        {suffix && <small>{suffix}</small>}
        <ChevronLeft />
      </button>
    )
  }
  const exportMode = mode === 'download' || mode === 'auto'
  const unlock = mode === 'restore' && !preview
  return (
    <Modal
      title={titles[mode]}
      close={() => {
        if (canLeave()) close()
      }}
      error={problem || error}
      busy={busy || wait}
    >
      {mode === 'main' ? (
        <div className="options">
          {item('requests', Inbox)}
          {item('website', Globe2)}
          {item('members', Users)}
          {item('traffic', ChartNoAxesCombined)}
          <button
            className="option"
            onClick={() => {
              const next = dark ? 'light' : 'dark'
              setTheme(next)
              setDark(!dark)
              localStorage.setItem('p10-theme', next)
            }}
          >
            {dark ? <Sun /> : <Moon />}
            <span>ظاهر پنل</span>
            <small>{dark ? 'تیره' : 'روشن'}</small>
          </button>
          <label className="option">
            <LayoutDashboard />
            <span>تعداد ردیف‌های داشبورد</span>
            <select
              defaultValue={localStorage.getItem('p10-rows') || '4'}
              onChange={(e) => localStorage.setItem('p10-rows', e.target.value)}
            >
              {[2, 4, 6, 8].map((n) => (
                <option key={n} value={n}>
                  {fa(n)}
                </option>
              ))}
            </select>
          </label>
          <label className="option">
            <Bell />
            <span>یادآوری کلاس</span>
            <select
              value={lead}
              onChange={async (e) => {
                const v = Number(e.target.value)
                if (await requestReminder(v)) {
                  setLead(v)
                  setProblem('')
                } else setProblem('اعلان‌ها در این مرورگر در دسترس نیست یا اجازه داده نشده است.')
              }}
            >
              <option value={0}>خاموش</option>
              {[5, 15, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {fa(n)} دقیقه قبل
                </option>
              ))}
            </select>
          </label>
          <small>یادآوری تا زمانی که پنل باز است و مرورگر اجازه اجرا می‌دهد، فعال می‌ماند.</small>
          {item(
            'install',
            Smartphone,
            pwa.waiting ? 'نسخهٔ جدید' : pwa.installed ? 'نصب‌شده' : undefined,
          )}
          {item('offline', CloudOff, device.copy ? 'فعال' : 'خاموش')}
          <h3>امنیت حساب</h3>
          {item('password', LockKeyhole)}
          {item(twoFactor ? 'disable2fa' : 'enable2fa', ShieldCheck, twoFactor ? 'فعال' : 'خاموش')}
          {item('revoke', MonitorOff)}
          <h3>اطلاعات و پشتیبان‌گیری</h3>
          <button className="option" onClick={recovery}>
            <History />
            <span>سوابق و بازیابی</span>
            <small>سطل زباله</small>
            <ChevronLeft />
          </button>
          {item('download', Download)}
          {picker && item('auto', FolderSync, auto ? 'فعال' : 'خاموش')}
          {item('restore', FileUp)}
        </div>
      ) : (
        <>
          <button className="link" disabled={busy || wait} onClick={() => go('main')}>
            <ArrowRight />
            بازگشت به تنظیمات
          </button>
          {mode === 'website' || mode === 'members' || mode === 'traffic' ? (
            <>
              {(!pwa.online || device.disconnected) && (
                <p role="status">برای ذخیرهٔ تغییرات به اینترنت وصل شوید.</p>
              )}
              {mode === 'website' ? (
                <SiteManager setWait={setWait} onDirty={onDirty} />
              ) : mode === 'members' ? (
                <MembersAdmin students={data.students} setWait={setWait} />
              ) : (
                <SiteStats />
              )}
            </>
          ) : mode === 'requests' ? (
            device.disconnected || !pwa.online ? (
              <p>
                برای مشاهدهٔ درخواست‌های عضویت، اتصال به اینترنت و وضعیت همگام‌سازی پنل را بررسی کنید.
              </p>
            ) : (
              <EnrollmentRequests busy={busy || wait} setWait={setWait} />
            )
          ) : mode === 'install' ? (
            <InstallGuide busy={busy} />
          ) : mode === 'offline' ? (
            <>
              {device.comparison && <OfflineComparison local={data} remote={device.comparison} />}
              <OfflineSettings device={device} backup={() => go('download')} />
            </>
          ) : mode === 'auto' && auto ? (
            <div className="stack">
              <p>
                پوشه انتخابی‌ <bdi>{auto.dir.name}</bdi>
              </p>
              <button
                className="secondary danger"
                onClick={() => {
                  setAuto()
                  success('پشتیبان‌گیری خودکار متوقف شد')
                }}
              >
                توقف پشتیبان‌گیری
              </button>
            </div>
          ) : (
            <form className="stack" key={mode + !!preview} onSubmit={submit}>
              {mode === 'auto' && (
                <p>
                  با هر ذخیره، نسخه رمزدار امروز در پوشه انتخابی به‌روز می‌شود. با بستن یا تازه‌سازی
                  صفحه، ذخیره خودکار متوقف می‌شود. فایل روزهای قبل در پوشه باقی می‌ماند.
                </p>
              )}
              {exportMode && (
                <>
                  <small>
                    رمز مستقلی برای فایل انتخاب کنید. بدون این رمز، بازیابی ممکن نیست. رمز ورود و تنظیمات
                    امنیتی، دوره‌های ضبط‌شده و پیشرفت تماشا در فایل قرار نمی‌گیرند.
                  </small>
                  {passwordField('رمز فایل (حداقل ۱۲ کاراکتر)', 'backup')}
                  {passwordField('تکرار رمز فایل', 'repeat')}
                </>
              )}
              {unlock && (
                <>
                  <label>
                    انتخاب فایل پشتیبان
                    <input name="file" type="file" accept=".p10" required />
                  </label>
                  {passwordField('رمز فایل', 'backup')}
                </>
              )}
              {preview && (
                <>
                  <p>
                    نسخه {new Date(preview.created).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })}
                  </p>
                  <strong>
                    {fa(preview.data.students.length)} دانش‌آموز، {fa(preview.data.lessons.length)} جلسه
                    و {fa(preview.data.payments.length)} پرداخت
                  </strong>
                  <label className="check">
                    <input type="checkbox" required />
                    تأیید می‌کنم که تمام پرونده‌ها، جلسات و پرداخت‌های فعلی با این نسخه جایگزین و کدهای
                    ورود و دسترسی دانش‌آموزان به دوره‌ها لغو شوند. دوره‌ها و ویدئوها روی سرور باقی
                    می‌مانند.
                  </label>
                </>
              )}
              {mode === 'revoke' && <p>همه دستگاه‌ها به‌جز همین مرورگر باید دوباره وارد شوند.</p>}
              {otp && (
                <>
                  <p>
                    این کد را با برنامه رمزساز اسکن کنید. کلید راه‌اندازی را در محل امنی نگه دارید تا اگر
                    گوشی‌تان در دسترس نبود، بتوانید رمزساز را دوباره تنظیم کنید.
                  </p>
                  <div className="qr">
                    <QRCodeSVG value={otp.toString()} size={170} />
                  </div>
                  <code dir="ltr">{otp.secret.base32}</code>
                </>
              )}
              {!unlock && !exportMode && passwordField('رمز ورود فعلی', 'currentPassword')}
              {mode === 'password' && (
                <>
                  {passwordField('رمز جدید (حداقل ۱۲ کاراکتر)', 'newPassword')}
                  {passwordField('تکرار رمز جدید', 'repeat')}
                </>
              )}
              {(mode === 'enable2fa' || mode === 'disable2fa') && (
                <label>
                  کد ۶ رقمی رمزساز
                  <input
                    name="code"
                    dir="ltr"
                    inputMode="numeric"
                    minLength={6}
                    maxLength={6}
                    autoComplete="one-time-code"
                    required
                  />
                </label>
              )}
              <button disabled={busy || wait} className={preview ? 'primary destructive' : 'primary'}>
                {wait || busy
                  ? 'در حال انجام…'
                  : unlock
                    ? 'بررسی فایل'
                    : preview
                      ? 'تأیید و جایگزینی اطلاعات'
                      : mode === 'auto'
                        ? 'انتخاب پوشه'
                        : titles[mode]}
              </button>
            </form>
          )}
        </>
      )}
    </Modal>
  )
}
