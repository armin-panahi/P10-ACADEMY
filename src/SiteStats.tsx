import { useEffect, useState } from 'react'
import { ChartColumn, RefreshCw } from 'lucide-react'
import { addDays, fa, shortDate } from './dates'
import './site-stats.css'

type Counts = Record<string, number>
type Report = { today: string; days: Record<string, Counts>; labels: Record<string, string> }
const pages: Record<string, string> = {
  home: 'خانه',
  magazine: 'مجله',
  privacy: 'حریم خصوصی',
  contact: 'تماس با ما',
  terms: 'شرایط استفاده',
  about: 'دربارهٔ آکادمی',
}
const num = (value: number) => value.toLocaleString('fa-IR')

function pageViews(counts: Counts) {
  return Object.entries(counts).reduce(
    (n, [key, count]) => n + (pages[key] || /^(course|article|path):/.test(key) ? count : 0),
    0,
  )
}

function Bars({ rows }: { rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map(([, count]) => count))
  return (
    <ul>
      {rows.map(([label, count], i) => (
        <li key={i}>
          <span dir="auto">{label}</span>
          <meter min={0} max={max} value={count} aria-hidden="true" />
          <b>{num(count)}</b>
        </li>
      ))}
    </ul>
  )
}

function Summary({ report, period }: { report: Report; period: number }) {
  const counts: Counts = {}
  const days: [string, number][] = Array.from({ length: period }, (_, index) => {
    const date = addDays(report.today, -index)
    const day = report.days[date] || {}
    for (const [key, count] of Object.entries(day)) counts[key] = (counts[key] || 0) + count
    return [index ? shortDate(date) : 'امروز', pageViews(day)]
  })
  const top = (kind: string) =>
    Object.entries(counts)
      .filter(([key]) => (kind ? key.startsWith(kind + ':') : pages[key]))
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map<[string, number]>(([key, n]) => [
        pages[key] || report.labels[key] || key.split(':')[1]!,
        n,
      ])
  const requests: [string, number][] = [
    ['کلاس خصوصی', counts['request:class'] || 0],
    ['مشاوره', counts['request:consult'] || 0],
    ['دوره', counts['request:course'] || 0],
  ]
  const sections: [string, string][] = [
    ['course', 'دوره‌های پربازدید'],
    ['path', 'مسیرهای پربازدید'],
    ['preview', 'پیش‌نمایش مسیرها'],
    ['article', 'مقاله‌های پربازدید'],
    ['', 'صفحه‌های عمومی'],
  ]
  if (!Object.keys(counts).length)
    return <p role="status">در این بازه هنوز فعالیتی برای نمایش ثبت نشده است.</p>
  return (
    <>
      <dl>
        <div>
          <dt>بازدید صفحه</dt>
          <dd>{num(pageViews(counts))}</dd>
        </div>
        <div>
          <dt>درخواست</dt>
          <dd>{num(requests.reduce((n, [, count]) => n + count, 0))}</dd>
        </div>
        <div>
          <dt>تمرین</dt>
          <dd>{num(counts.practice || 0)}</dd>
        </div>
      </dl>
      {period > 1 && (
        <details key={period} open={period === 7}>
          <summary>بازدید روزانه</summary>
          <Bars rows={days} />
        </details>
      )}
      <section>
        <h3>درخواست‌های ثبت‌شده در سایت</h3>
        <Bars rows={requests} />
      </section>
      {sections.map(([kind, title]) => {
        const rows = top(kind)
        return rows.length ? (
          <section key={kind}>
            <h3>{title}</h3>
            <Bars rows={rows} />
          </section>
        ) : null
      })}
    </>
  )
}

export function SiteStats() {
  const [report, setReport] = useState<Report>()
  const [version, refresh] = useState(0)
  const [period, choose] = useState(7)
  const [loading, setLoading] = useState(true)
  const [message, show] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    show('')
    async function load() {
      try {
        const res = await fetch('/api/traffic', { cache: 'no-store', signal: controller.signal })
        if (!res.ok) throw new Error(String(res.status))
        const data = await res.json()
        if (!controller.signal.aborted) setReport(data)
      } catch (error) {
        if (!controller.signal.aborted) {
          setReport(undefined)
          show(
            error instanceof Error && error.message === '401'
              ? 'برای دیدن آمار دوباره وارد پنل شوید.'
              : 'دریافت آمار ممکن نشد. دوباره تلاش کنید.',
          )
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [version])

  return (
    <div className="site-stats" aria-busy={loading}>
      <div className="stats-tools">
        <span>
          <ChartColumn aria-hidden />
          آمار سایت عمومی
        </span>
        <button
          type="button"
          className="link"
          onClick={() => refresh(version + 1)}
          disabled={loading}
        >
          <RefreshCw aria-hidden />
          به‌روزرسانی
        </button>
      </div>
      <div className="stats-period" role="group" aria-label="بازهٔ زمانی آمار">
        {[1, 7, 30].map((days) => (
          <button
            type="button"
            key={days}
            aria-pressed={period === days}
            onClick={() => choose(days)}
          >
            {days === 1 ? 'امروز' : fa(days) + ' روز اخیر'}
          </button>
        ))}
      </div>
      {message && <p role="alert">{message}</p>}
      {loading && <p role="status">در حال دریافت آمار…</p>}
      {report && (
        <>
          <small>تا {shortDate(report.today)}، به وقت تهران</small>
          <Summary report={report} period={period} />
        </>
      )}
      <small>
        شمارش‌ها تقریبی‌اند و بازدید تکراری هم شمرده می‌شود. فقط جمع روزانهٔ فعالیت‌ها تا ۳۰ روز نگه
        داشته می‌شود. برای پیگیری درخواست‌ها به صندوق درخواست‌های عضویت بروید.
      </small>
    </div>
  )
}
