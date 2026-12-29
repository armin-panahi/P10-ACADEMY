import { useState } from 'react'
import { fa, fullDate, money } from './dates'
import { statusLabel } from './domain'
import type { Data, Lesson, Payment, Student } from './model'
import './offline-comparison.css'

import { fields, show } from './change-values'
type Row = Student | Lesson | Payment

function describe(row: Row, data: Data, key?: string): string {
  if (!key) {
    if ('name' in row) return row.name
    if ('status' in row) return statusLabel[row.status] + ' · ' + money(row.fee)
    return money(row.amount) + (row.note ? ' · ' + row.note : '')
  }
  return show(Reflect.get(row, key), key, data)
}

function differences(local: Data, remote: Data) {
  const rows = []
  for (const kind of ['students', 'lessons', 'payments'] as const) {
    const first = new Map<string, Row>(local[kind].map((r) => [r.id, r]))
    const second = new Map<string, Row>(remote[kind].map((r) => [r.id, r]))
    for (const id of new Set([...first.keys(), ...second.keys()])) {
      const a = first.get(id)
      const b = second.get(id)
      const row = (a ?? b)!
      const keys =
        a && b
          ? Object.keys(fields).filter(
              (key) => JSON.stringify(Reflect.get(a, key)) !== JSON.stringify(Reflect.get(b, key)),
            )
          : [undefined]
      if (!keys.length) continue
      const owner = 'studentId' in row ? row.studentId : id
      const name = (
        local.students.find((s) => s.id === owner) ?? remote.students.find((s) => s.id === owner)
      )?.name
      const title =
        'status' in row
          ? 'جلسه · ' + fullDate(row.date) + ' · ' + fa(row.time)
          : 'amount' in row
            ? 'پرداخت · ' + fullDate(row.date)
            : 'پرونده'
      rows.push({ id: kind + id, title, name, keys, a, b })
    }
  }
  return rows
}

// Keep this comparison inside the unlocked teacher panel. Never copy either
// version to browser history, localStorage or the offline application shell.
export function OfflineComparison({ local, remote }: { local: Data; remote: Data }) {
  const [limit, setLimit] = useState(8)
  const rows = differences(local, remote)
  if (!rows.length) return null
  return (
    <details className="offline-compare">
      <summary>مقایسه با سرور · {fa(rows.length)} مورد متفاوت</summary>
      {rows.slice(0, limit).map(({ id, title, name, keys, a, b }) => (
        <div key={id}>
          <strong>
            {name} · {title}
          </strong>
          {keys.map((key) => (
            <section key={key ?? 'row'}>
              {key && <small>{fields[key]}</small>}
              <span>
                <b>این دستگاه</b>
                {a ? describe(a, local, key) : 'وجود ندارد'}
              </span>
              <span>
                <b>سرور</b>
                {b ? describe(b, remote, key) : 'وجود ندارد'}
              </span>
            </section>
          ))}
        </div>
      ))}
      {limit < rows.length && (
        <button className="link" type="button" onClick={() => setLimit(limit + 8)}>
          نمایش بیشتر
        </button>
      )}
    </details>
  )
}
