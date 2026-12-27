import { useState } from 'react'
import { BookOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { fa, shortDate } from './dates'
import type { Student, Lesson, Learning } from './model'
import { Modal } from './UI'

const labels = { todo: 'شروع نشده', current: 'در حال یادگیری', done: 'تکمیل شده' }
const fields = [
  ['strengths', 'نقاط قوت'],
  ['focus', 'نیاز به تمرین'],
  ['projects', 'پروژه‌ها'],
  ['notes', 'یادداشت خصوصی مدرس'],
] as const
const blank: Learning = { level: '', notes: '', projects: '', strengths: '', focus: '', topics: [] }
type Props = {
  s: Student
  held: Lesson[]
  onSave: (s: Student) => Promise<boolean>
  edit: (l: Lesson) => void
  error: string
  clear: () => void
  busy: boolean
}
export function LearningPanel({ s, held, onSave, edit, busy, error, clear }: Props) {
  const [draft, setDraft] = useState<Learning>()
  const value = s.learning ?? blank
  const completed = value.topics.filter((t) => t.state === 'done').length
  const minutes = held.reduce((n, l) => n + l.minutes, 0)
  const work = held.filter((l) => l.homework.trim()).reverse()
  function updateTopic(id: string, patch: Partial<Learning['topics'][number]>) {
    if (draft)
      setDraft({ ...draft, topics: draft.topics.map((t) => (t.id === id ? { ...t, ...patch } : t)) })
  }
  return (
    <div className="learning">
      <div className="learn-head">
        <strong>
          <BookOpen /> {value.level || 'مسیر یادگیری'}
        </strong>
        {!s.archived && (
          <button className="secondary" onClick={() => setDraft(value)}>
            <Pencil />
            ویرایش مسیر
          </button>
        )}
      </div>
      <div className="stats">
        <span>
          آموزش
          <b>
            {fa(Math.floor(minutes / 60))} ساعت و {fa(minutes % 60)} دقیقه
          </b>
        </span>
        <span>
          مباحث کامل‌شده
          <b>
            {fa(completed)} از {fa(value.topics.length)}
          </b>
        </span>
        <span>
          تکالیف انجام‌شده
          <b>
            {fa(work.filter((l) => l.completed).length)} از {fa(work.length)}
          </b>
        </span>
      </div>
      {value.topics.length > 0 && (
        <>
          <div className="meter">
            <progress aria-label="پیشرفت یادگیری" value={completed} max={value.topics.length} />
            <b>{fa(Math.round((completed * 100) / value.topics.length))}٪</b>
          </div>
          {value.topics.map((t) => (
            <div key={t.id} className="row">
              <b>{t.title}</b>
              <small className={t.state === 'done' ? 'success' : ''}>{labels[t.state]}</small>
            </div>
          ))}
        </>
      )}
      {fields.map(
        ([key, title]) =>
          value[key] && (
            <div className="learn-text" key={key}>
              <b>{title}</b>
              <p>{value[key]}</p>
            </div>
          ),
      )}
      {work.length > 0 && (
        <details className="more-fields">
          <summary>تاریخچه تکالیف</summary>
          {work.map((l) => (
            <button key={l.id} className="row" disabled={s.archived} onClick={() => edit(l)}>
              <span>
                <small>{shortDate(l.date)}</small>
                {l.homework}
              </span>
              <small className={l.completed ? 'success' : ''}>
                {l.completed ? 'انجام شده' : 'در انتظار'}
              </small>
            </button>
          ))}
        </details>
      )}
      {draft && (
        <Modal
          title="مسیر یادگیری"
          busy={busy}
          error={error}
          close={() => {
            clear()
            setDraft(undefined)
          }}
        >
          <form
            className="stack"
            inert={busy}
            onSubmit={async (e) => {
              e.preventDefault()
              if (busy) return
              const topics = draft.topics.map((t) => ({ ...t, title: t.title.trim() }))
              if (await onSave({ ...s, learning: { ...draft, topics } })) setDraft(undefined)
            }}
          >
            <label>
              سطح مهارت
              <input
                maxLength={100}
                value={draft.level}
                onChange={(e) => setDraft({ ...draft, level: e.target.value })}
              />
            </label>
            {draft.topics.map((t) => (
              <div key={t.id} className="topic-edit">
                <input
                  required
                  pattern=".*\S.*"
                  aria-label="عنوان مبحث"
                  placeholder="عنوان مبحث"
                  maxLength={150}
                  value={t.title}
                  onChange={(e) => updateTopic(t.id, { title: e.target.value })}
                />
                <select
                  aria-label="وضعیت مبحث"
                  value={t.state}
                  onChange={(e) => updateTopic(t.id, { state: e.target.value as typeof t.state })}
                >
                  {Object.entries(labels).map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="icon danger"
                  aria-label="حذف مبحث"
                  onClick={() =>
                    setDraft({ ...draft, topics: draft.topics.filter((x) => x.id !== t.id) })
                  }
                >
                  <Trash2 />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="secondary"
              onClick={() =>
                setDraft({
                  ...draft,
                  topics: [...draft.topics, { id: crypto.randomUUID(), title: '', state: 'todo' }],
                })
              }
            >
              <Plus />
              افزودن مبحث
            </button>
            {fields.map(([key, title]) => (
              <label key={key}>
                {title}
                <textarea
                  maxLength={10000}
                  rows={2}
                  value={draft[key]}
                  onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                />
              </label>
            ))}
            <button className="primary" disabled={busy}>
              ذخیره مسیر
            </button>
          </form>
        </Modal>
      )}
    </div>
  )
}
