import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Download, Printer, Share2 } from 'lucide-react'
import { fullDate, money, range, today } from './dates'
import { Brand, Modal } from './UI'
import type { Payment, Student } from './model'
import type { Ledger } from './payments'
import { receiptNumber } from './receipt-number'
import { receiptPdf, type ReceiptData, type ReceiptRow } from './receipt-pdf'
import './receipt.css'

export { receiptNumber }

const methods = {
  cash: 'نقدی',
  card: 'کارت',
  transfer: 'انتقال بانکی',
  online: 'آنلاین',
  other: 'سایر',
}

type Props = {
  payment: Payment
  student: Student
  ledger: Ledger
  close: () => void
}

// Keep a single explicit list of shareable values for screen, PDF, print
// and text. Teacher notes, contact information and payment IDs stay private.
function content(p: Payment, student: Student, ledger: Ledger, date: string): ReceiptData {
  const original = p.refundOf ? ledger.payments.find((row) => row.id === p.refundOf) : p
  const refunded = original ? (ledger.refunded.get(original.id) ?? 0) : 0
  const net = original ? original.amount - refunded : 0
  const transaction: ReceiptRow[] = [
    { label: 'دانش‌آموز', value: student.name },
    { label: p.refundOf ? 'تاریخ بازپرداخت' : 'تاریخ دریافت', value: fullDate(p.date) },
    { label: 'روش پرداخت', value: p.method ? methods[p.method] : 'ثبت نشده' },
  ]
  if (p.reference) transaction.push({ label: 'شماره پیگیری', value: p.reference, ltr: true })
  if (p.refundOf) transaction.push({ label: 'رسید اصلی', value: receiptNumber(p.refundOf), ltr: true })
  const sections: ReceiptData['sections'] = [{ title: 'مشخصات تراکنش', rows: transaction }]
  if (original && refunded > 0) {
    const rows: ReceiptRow[] = p.refundOf
      ? [
          { label: 'مبلغ پرداخت اصلی', value: money(original.amount) },
          { label: 'مجموع بازپرداخت‌ها', value: money(refunded) },
        ]
      : ledger.payments
          .filter((r) => r.refundOf === p.id)
          .map((r) => ({
            label: fullDate(r.date),
            number: receiptNumber(r.id),
            value: money(r.amount),
          }))
    rows.push({ label: 'خالص دریافتی', value: money(net) })
    sections.push({ title: 'بازپرداخت‌ها', rows })
  }
  if (original && net > 0) {
    const parts = ledger.allocated.get(original.id) ?? []
    const rows = parts.map(({ lesson, amount }) => ({
      label:
        (lesson.status === 'planned' ? 'پیش‌پرداخت ' : 'جلسهٔ ') +
        fullDate(lesson.date) +
        ' · ' +
        range(lesson),
      value: money(amount),
    }))
    const credit = net - parts.reduce((sum, part) => sum + part.amount, 0)
    if (credit > 0) rows.push({ label: 'اعتبار باقی‌مانده از این پرداخت', value: money(credit) })
    sections.push({ title: p.refundOf ? 'تخصیص فعلی پرداخت اصلی' : 'سهم جلسات از این پرداخت', rows })
  }
  sections.push({
    title: 'مانده‌حساب تا ' + fullDate(date),
    rows: [
      { label: 'بدهی جلسات برگزارشده', value: money(ledger.debt) },
      { label: 'اعتبار آزاد', value: money(ledger.credit) },
      { label: 'پیش‌پرداخت جلسات آینده', value: money(ledger.prepaid) },
    ],
  })
  return {
    title: p.refundOf ? 'رسید بازپرداخت' : 'رسید پرداخت',
    number: receiptNumber(p.id),
    amount: money(p.amount),
    sections,
  }
}

function Paper({ data }: { data: ReceiptData }) {
  return (
    <article className="p10-receipt" dir="rtl">
      <div className="proof-logo">
        <Brand />
        <div>
          <strong>{data.title}</strong>
          <small dir="ltr">{data.number}</small>
        </div>
      </div>
      <div className="proof-total">{data.amount}</div>
      {data.sections.map(({ title, rows }) => (
        <section key={title}>
          <h3>{title}</h3>
          <dl>
            {rows.map(({ label, value, ltr, number }, i) => (
              <div key={i}>
                <dt>
                  {label}
                  {number && <small dir="ltr">{number}</small>}
                </dt>
                <dd>
                  <bdi dir={ltr ? 'ltr' : 'auto'}>{value}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </article>
  )
}

export function Receipt({ payment, student, ledger, close }: Props) {
  const date = today()
  const data = useMemo(() => content(payment, student, ledger, date), [payment, student, ledger, date])
  const [result, setResult] = useState<{ data: ReceiptData; file?: File }>()
  const [message, setMessage] = useState('')
  const [manual, setManual] = useState(false)
  const text = [
    'P10 Academy',
    data.title + ' · ' + data.number,
    data.amount,
    ...data.sections.flatMap((s) => [
      '',
      s.title,
      ...s.rows.map((r) => [r.label, r.number, r.value].filter(Boolean).join(' · ')),
    ]),
  ].join('\n')
  // Web Share needs an active click, so prepare the private file in memory
  // ahead of time. A slow or cancelled render cannot replace a newer receipt.
  useEffect(() => {
    const controller = new AbortController()
    receiptPdf(data, controller.signal).then(
      (file) => {
        if (!controller.signal.aborted) setResult({ data, file })
      },
      () => {
        if (!controller.signal.aborted) setResult({ data })
      },
    )
    return () => controller.abort()
  }, [data])
  const ready = result?.data === data
  const file = ready ? result.file : undefined
  const native = typeof navigator.share === 'function'
  function download() {
    if (!file) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = file.name
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  }
  async function share() {
    setMessage('')
    if (native) {
      try {
        const files = file ? [file] : []
        const payload = file && navigator.canShare?.({ files }) ? { files } : { text }
        await navigator.share({ title: data.title + ' · P10 Academy', ...payload })
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return
        setMessage('اشتراک‌گذاری در این دستگاه انجام نشد. متن زیر را کپی کنید.')
        setManual(true)
      }
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      setMessage('متن رسید کپی شد.')
    } catch {
      setMessage('برای کپی، متن زیر را انتخاب کنید.')
      setManual(true)
    }
  }
  return (
    <>
      <Modal title={data.title} busy={false} close={close} error="">
        <div className="proof-actions">
          <button type="button" className="primary" onClick={download} disabled={!file}>
            <Download />
            {ready ? 'دانلود PDF' : 'آماده‌سازی PDF…'}
          </button>
          <button type="button" className="secondary" onClick={() => window.print()}>
            <Printer />
            چاپ
          </button>
          <button type="button" className="secondary" onClick={share} disabled={native && !ready}>
            {native ? (
              <>
                <Share2 />
                اشتراک‌گذاری
              </>
            ) : (
              <>
                <Copy />
                کپی متن رسید
              </>
            )}
          </button>
        </div>
        {ready && !file && <small role="status">برای ذخیرهٔ PDF از گزینهٔ «چاپ» استفاده کنید.</small>}
        {message && <small role="status">{message}</small>}
        {manual && (
          <textarea
            aria-label="متن رسید"
            readOnly
            rows={5}
            value={text}
            onFocus={(e) => e.target.select()}
          />
        )}
        <Paper data={data} />
      </Modal>
      {createPortal(
        <div aria-hidden className="p10-receipt-print">
          <Paper data={data} />
        </div>,
        document.body,
      )}
    </>
  )
}
