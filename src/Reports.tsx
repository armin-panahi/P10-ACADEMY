import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Download, FileText, Printer } from 'lucide-react'
import type { Data, Student } from './model'
import { fa, fullDate, money, today } from './dates'
import { account } from './domain'
import { Brand, Empty, Modal } from './UI'
import { jalaliDate, overview, paymentsCSV, receipts } from './reports-helpers'
import './reports.css'

function downloadCSV(report: ReturnType<typeof receipts>) {
  const file = new Blob([paymentsCSV(report.rows)], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = 'P10-receipts-' + report.selected.start + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}

export function Reports({ data }: { data: Data }) {
  const now = today()
  const [offset, setOffset] = useState(0)
  const [limit, setLimit] = useState(6)
  const totals = useMemo(() => overview(data, now), [data, now])
  const report = useMemo(() => receipts(data, now, offset), [data, now, offset])
  const peak = Math.max(1, ...report.months.map((m) => m.total))
  function move(value: number) {
    setOffset(value)
    setLimit(6)
  }
  return (
    <div className="p10-reports">
      <h2>دریافتی تا امروز</h2>
      <small>
        خالص دریافتی با احتساب پیش‌پرداخت‌ها و پرونده‌های بایگانی‌شده و کسر بازپرداخت‌ها در تاریخ برگشت
        وجه
      </small>
      <div className="rep-totals">
        <div>
          امروز<b>{money(totals.day)}</b>
        </div>
        <div>
          این هفته<b>{money(totals.week)}</b>
        </div>
        <div>
          این ماه<b>{money(totals.month)}</b>
        </div>
        <div>
          امسال<b>{money(totals.year)}</b>
        </div>
      </div>
      <div className="rep-highlights">
        <div>
          مطالبات فعال<b>{money(totals.debt)}</b>
          {!!totals.archivedDebt && <small>بدهی بایگانی‌شده جداگانه {money(totals.archivedDebt)}</small>}
        </div>
        <div>
          برآورد شهریه {totals.forecastMonth}
          <b>{money(totals.plans)}</b>
          <small>{fa(totals.count)} جلسه برنامه‌ریزی‌شده، پیش از کسر پیش‌پرداخت</small>
        </div>
      </div>
      <section>
        <div className="rep-nav">
          <button
            type="button"
            className="icon"
            aria-label="ماه قبل"
            disabled={offset <= -300}
            onClick={() => move(offset - 1)}
          >
            <ChevronRight />
          </button>
          <h2 aria-live="polite">{report.selected.title}</h2>
          <button
            type="button"
            className="icon"
            aria-label="ماه بعد"
            disabled={!offset}
            onClick={() => move(offset + 1)}
          >
            <ChevronLeft />
          </button>
          {offset !== 0 && (
            <button className="link" onClick={() => move(0)}>
              ماه جاری
            </button>
          )}
        </div>
        <div className="rep-body">
          <div>
            <h3>روند دریافتی</h3>
            <small>
              {!offset ? 'تا امروز، ' : ''}
              {report.change
                ? money(Math.abs(report.change)) + (report.change > 0 ? ' بیشتر' : ' کمتر')
                : 'بدون تغییر'}{' '}
              نسبت به کل ماه قبل
            </small>
            <div className="rep-chart">
              {report.months.map((m) => (
                <div key={m.start}>
                  <span>{m.title}</span>
                  <progress aria-label={'دریافتی ' + m.title} max={peak} value={Math.max(0, m.total)} />
                  <b>{money(m.total)}</b>
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="rep-list-head">
              <h3>ریز دریافتی‌ها</h3>
              <button
                className="link"
                disabled={!report.rows.length}
                onClick={() => downloadCSV(report)}
                aria-label="دانلود دریافتی‌های ماه به‌صورت CSV"
              >
                <Download />
                خروجی CSV
              </button>
            </div>
            {!report.rows.length ? (
              <Empty>پرداختی در این ماه ثبت نشده است.</Empty>
            ) : (
              <>
                {report.rows.slice(0, limit).map(({ payment: p, student: s }) => (
                  <div key={p.id} className="rep-line rep-payment">
                    <div>
                      <b>{s.name}</b>
                      <small>
                        {jalaliDate(p.date)}
                        {s.archived ? ' · بایگانی' : ''}
                      </small>
                    </div>
                    <span>
                      {p.refundOf ? 'بازپرداخت · ' : ''}
                      {money(p.refundOf ? -p.amount : p.amount)}
                    </span>
                  </div>
                ))}
                {limit < report.rows.length && (
                  <button className="link" onClick={() => setLimit(limit + 12)}>
                    نمایش بیشتر
                  </button>
                )}
                <div className="rep-line">
                  <b>جمع {fa(report.rows.length)} پرداخت</b>
                  <b>{money(report.total)}</b>
                </div>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

type StatementProps = { data: Data; s: Student }

function StatementContent({ data, s }: StatementProps) {
  const ledger = useMemo(() => account(data, s.id), [data, s.id])
  const amount = (n: number) => n.toLocaleString('fa-IR')
  return (
    <article className="p10-statement">
      <div className="rep-letterhead">
        <Brand />
        <small>{fullDate(today())}</small>
      </div>
      <h2>صورت‌حساب {s.name}</h2>
      <small>{fa(ledger.held.length)} جلسه برگزارشده · همه مبالغ به تومان</small>
      <dl>
        <div>
          <dt>شهریه جلسات برگزارشده</dt>
          <dd>{amount(ledger.held.reduce((n, l) => n + ledger.bill.charge(l), 0))}</dd>
        </div>
        <div>
          <dt>کل پرداختی</dt>
          <dd>{amount(ledger.total)}</dd>
        </div>
        <div>
          <dt>اعتبار آزاد</dt>
          <dd>{amount(ledger.credit)}</dd>
        </div>
        <div>
          <dt>پیش‌پرداخت جلسات آینده</dt>
          <dd>{amount(ledger.prepaid)}</dd>
        </div>
        <div>
          <dt>بدهی جلسات برگزارشده</dt>
          <dd>{amount(ledger.debt)}</dd>
        </div>
      </dl>
      {ledger.held.length > 0 && (
        <div className="rep-table">
          <table>
            <caption>جلسات برگزارشده</caption>
            <thead>
              <tr>
                <th>جلسه</th>
                <th>شهریه</th>
                <th>پرداختی</th>
                <th>مانده</th>
              </tr>
            </thead>
            <tbody>
              {ledger.held.map((l) => (
                <tr key={l.id}>
                  <td data-label="جلسه">
                    {jalaliDate(l.date)}
                    <small>{fa(l.time)}</small>
                  </td>
                  <td data-label="شهریه">
                    {amount(ledger.bill.charge(l))}
                    {l.plan && <small>{ledger.bill.label(l)}</small>}
                  </td>
                  <td data-label="پرداختی">{amount(ledger.paid.get(l.id) ?? 0)}</td>
                  <td data-label="مانده">{amount(ledger.due(l))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {ledger.payments.length > 0 && (
        <div className="rep-table">
          <table>
            <caption>سابقه پرداخت</caption>
            <thead>
              <tr>
                <th>تاریخ</th>
                <th>مبلغ</th>
                <th>محل مصرف و اعتبار</th>
              </tr>
            </thead>
            <tbody>
              {ledger.payments.map((p) => {
                const rows = ledger.allocated.get(p.id) ?? []
                const unused = ledger.net(p) - rows.reduce((n, r) => n + r.amount, 0)
                return (
                  <tr key={p.id}>
                    <td data-label="تاریخ">{jalaliDate(p.date)}</td>
                    <td data-label="مبلغ">{amount(p.refundOf ? -p.amount : p.amount)}</td>
                    <td data-label="محل مصرف و اعتبار" className="rep-allocations">
                      {p.refundOf && <small>بازپرداخت</small>}
                      {ledger.refunded.has(p.id) && (
                        <small>مبلغ برگشتی · {amount(ledger.refunded.get(p.id)!)}</small>
                      )}
                      {rows.map(({ lesson: l, amount: value }) => (
                        <small key={l.id}>
                          {l.status === 'planned' ? 'پیش‌پرداخت' : 'جلسه'} {jalaliDate(l.date)} ساعت{' '}
                          {fa(l.time)} · {amount(value)}
                        </small>
                      ))}
                      {unused > 0 && <small>اعتبار آزاد · {amount(unused)}</small>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </article>
  )
}

export function Statement(props: StatementProps) {
  const [open, setOpen] = useState(false)
  const page = open && <StatementContent {...props} />
  return (
    <>
      <button className="secondary" type="button" onClick={() => setOpen(true)}>
        <FileText />
        صورت‌حساب
      </button>
      {open && (
        <Modal title="پیش‌نمایش صورت‌حساب" busy={false} close={() => setOpen(false)} error="">
          <button className="primary rep-print" type="button" onClick={() => window.print()}>
            <Printer />
            چاپ یا ذخیره PDF
          </button>
          {page}
        </Modal>
      )}
      {open && createPortal(<div className="p10-statement-print">{page}</div>, document.body)}
    </>
  )
}
