import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChartNoAxesColumn,
  ChevronDown,
  CirclePlay,
  Clock3,
  FileVideo,
  ListVideo,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react'
import { fa } from './dates'
import { Empty, Modal, Person } from './UI'
import type { Data, Student } from './model'
import {
  deleteCourse,
  discardVideo,
  loadCourses,
  saveCourse,
  uploadVideo,
  videoUrl,
  type AdminCatalog,
  type Course,
  type CourseLesson,
} from './courses'
import './course-manager.css'

type Props = { data: Data; disabled: boolean }
const blankCourse = (): Course => ({
  id: crypto.randomUUID(),
  version: '',
  title: '',
  description: '',
  published: false,
  studentIds: [],
  lessons: [],
})

function message(error: unknown) {
  return error instanceof Error && error.message ? error.message : 'درخواست انجام نشد. دوباره تلاش کنید.'
}

function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return fa(minutes + ':' + String(seconds % 60).padStart(2, '0'))
}

function fileDuration(file: File) {
  return new Promise<number>((resolve, reject) => {
    const player = document.createElement('video')
    const url = URL.createObjectURL(file)
    const timeout = setTimeout(finish, 6000)
    function finish() {
      clearTimeout(timeout)
      const seconds = player.duration
      const failed = !!player.error
      player.onloadedmetadata = player.onerror = null
      player.removeAttribute('src')
      player.load()
      URL.revokeObjectURL(url)
      if (failed)
        reject(
          new Error('مرورگر نمی‌تواند این ویدئو را پخش کند. یک فایل MP4 یا WebM قابل پخش انتخاب کنید.'),
        )
      else resolve(seconds > 0 && seconds <= 604800 ? Math.round(seconds) : 0)
    }
    player.preload = 'metadata'
    player.onloadedmetadata = player.onerror = finish
    player.src = url
  })
}

function forget(media: string) {
  void discardVideo(media).catch(() => {
    // Cleanup is best effort. Never delete an already submitted file from this editor.
  })
}

function Enrollment({
  students,
  enabledIds,
  selected,
  change,
}: {
  students: Student[]
  enabledIds: string[]
  selected: string[]
  change: (ids: string[]) => void
}) {
  const [query, setQuery] = useState('')
  const visible = students.filter((s) => s.name.toLowerCase().includes(query.toLowerCase().trim()))
  return (
    <details className="cm-enrollment">
      <summary>دسترسی دانش‌آموزان ({fa(selected.length)})</summary>
      {!students.length ? (
        <small>هنوز دانش‌آموز فعالی ندارید.</small>
      ) : (
        <>
          <small>برای تماشای دوره، پنل دانش‌آموز را از پرونده‌اش فعال کنید.</small>
          {students.length > 5 && (
            <input
              type="search"
              placeholder="جست‌وجوی دانش‌آموز"
              aria-label="جست‌وجوی دانش‌آموز"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          <div className="cm-people">
            {!visible.length && <small>دانش‌آموزی پیدا نشد.</small>}
            {visible.map((s) => (
              <label key={s.id} className="check">
                <input
                  type="checkbox"
                  checked={selected.includes(s.id)}
                  onChange={(e) =>
                    change(e.target.checked ? [...selected, s.id] : selected.filter((id) => id !== s.id))
                  }
                />
                <b>{s.name}</b>
                <small>{enabledIds.includes(s.id) ? s.subject : 'پنل غیرفعال'}</small>
              </label>
            ))}
          </div>
        </>
      )}
    </details>
  )
}

function CourseEditor({
  initial,
  students,
  enabledIds,
  disabled,
  close,
  saved,
}: {
  initial: Course
  students: Student[]
  enabledIds: string[]
  disabled: boolean
  close: () => void
  saved: (next: AdminCatalog, status: string) => void
}) {
  const [draft, setDraft] = useState(initial)
  const [expanded, setExpanded] = useState('')
  const [preview, setPreview] = useState('')
  const [saving, setSaving] = useState(false)
  const [percent, setPercent] = useState<number>()
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<'delete' | 'leave' | 'remove'>()
  const controller = useRef<AbortController | null>(null)
  const pending = useRef(new Set<string>())
  const fileInput = useRef<HTMLInputElement>(null)
  const footer = useRef<HTMLDivElement>(null)
  const uploading = percent !== undefined
  const busy = saving || uploading
  const dirty = draft !== initial || uploading
  const replacing = initial.lessons.some((l) => {
    const current = draft.lessons.find((item) => item.id === l.id)
    return current && l.media !== current.media
  })

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    const files = pending.current
    return () => {
      controller.current?.abort()
      files.forEach(forget)
      files.clear()
    }
  }, [])

  useEffect(() => {
    if (!expanded) return
    const input = document.getElementById('cm-lesson-title')
    input?.focus({ preventScroll: true })
    input?.scrollIntoView({ block: 'nearest' })
  }, [expanded])

  useEffect(() => {
    if (confirm) footer.current?.scrollIntoView({ block: 'nearest' })
  }, [confirm])

  function update(patch: Partial<Course>) {
    setError('')
    setDraft((old) => ({ ...old, ...patch }))
  }

  function editLesson(id: string, patch: Partial<CourseLesson>) {
    setError('')
    setDraft((old) => ({
      ...old,
      lessons: old.lessons.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }))
  }

  function addLesson() {
    const id = crypto.randomUUID()
    update({ lessons: [...draft.lessons, { id, title: '', description: '', media: '', duration: 0 }] })
    setExpanded(id)
  }

  function move(index: number, by: number) {
    const lessons = [...draft.lessons]
    const [item] = lessons.splice(index, 1)
    lessons.splice(index + by, 0, item!)
    update({ lessons })
  }

  function release(media: string) {
    if (pending.current.delete(media)) forget(media)
  }

  function remove() {
    const lesson = draft.lessons.find((l) => l.id === expanded)
    setConfirm(undefined)
    if (!lesson) return
    release(lesson.media)
    const lessons = draft.lessons.filter((l) => l.id !== lesson.id)
    update({ lessons, published: draft.published && lessons.length > 0 })
    setExpanded('')
  }

  async function upload(lesson: CourseLesson, file: File) {
    if (controller.current || disabled) return
    const current = new AbortController()
    controller.current = current
    setError('')
    setPercent(0)
    setPreview('')
    try {
      const seconds = await fileDuration(file)
      current.signal.throwIfAborted()
      const media = await uploadVideo(
        file,
        (value) => {
          if (!current.signal.aborted) setPercent(value)
        },
        current.signal,
      )
      if (current.signal.aborted) return forget(media)
      pending.current.add(media)
      release(lesson.media)
      editLesson(lesson.id, {
        media,
        duration: seconds,
        title: lesson.title.trim() || file.name.replace(/\.[^.]*$/, '').slice(0, 120),
      })
    } catch (reason) {
      if (!current.signal.aborted) setError(message(reason))
    } finally {
      controller.current = null
      setPercent(undefined)
    }
  }

  async function submit(deleting = false) {
    if (busy || disabled) return
    setError('')
    setConfirm(undefined)
    if (!deleting) {
      if (!draft.title.trim()) {
        document.getElementById('cm-title')?.focus()
        return setError('عنوان دوره را بنویسید.')
      }
      const invalid = draft.lessons.findIndex((l) => !l.title.trim() || !l.media)
      if (invalid >= 0) {
        setExpanded(draft.lessons[invalid]!.id)
        return setError('عنوان و ویدئوی درس ' + fa(invalid + 1) + ' را کامل کنید.')
      }
      // A server save may have succeeded even if its response is lost.
      pending.current.clear()
    }
    setSaving(true)
    try {
      const next = deleting ? await deleteCourse(initial) : await saveCourse(draft)
      saved(next, deleting ? 'دوره حذف شد.' : draft.published ? 'دوره منتشر شد.' : 'پیش‌نویس ذخیره شد.')
    } catch (reason) {
      setError(message(reason))
    } finally {
      setSaving(false)
    }
  }

  function cancel() {
    if (confirm) setConfirm(undefined)
    else if (draft === initial) close()
    else setConfirm('leave')
  }

  return (
    <Modal
      title={initial.version ? 'ویرایش دوره' : 'دوره جدید'}
      error={error}
      busy={busy}
      close={cancel}
    >
      <div className="cm-editor" inert={saving || !!confirm || (disabled && !uploading)}>
        <label>
          عنوان دوره
          <input
            data-search
            id="cm-title"
            dir="auto"
            maxLength={120}
            value={draft.title}
            placeholder="مثلاً مبانی پایتون"
            onChange={(e) => update({ title: e.target.value })}
          />
        </label>
        <label>
          توضیحات دوره
          <textarea
            dir="auto"
            rows={2}
            maxLength={2000}
            value={draft.description}
            placeholder="دانش‌آموز در این دوره چه یاد می‌گیرد؟"
            onChange={(e) => update({ description: e.target.value })}
          />
        </label>
        <div className="cm-line">
          <strong>درس‌ها ({fa(draft.lessons.length)})</strong>
          <button
            className="link"
            disabled={uploading || draft.lessons.length >= 100}
            onClick={addLesson}
          >
            <Plus aria-hidden /> افزودن درس
          </button>
        </div>
        {!draft.lessons.length && (
          <small>می‌توانید دوره را بدون درس هم به‌صورت پیش‌نویس ذخیره کنید.</small>
        )}
        {draft.lessons.map((lesson, i) => (
          <section className="cm-lesson" key={lesson.id}>
            <div className="cm-line">
              <button
                className="cm-toggle"
                disabled={uploading}
                aria-expanded={expanded === lesson.id}
                onClick={() => {
                  setExpanded(expanded === lesson.id ? '' : lesson.id)
                  setPreview('')
                }}
              >
                <ChevronDown aria-hidden />
                <span>
                  {fa(i + 1)}. <bdi>{lesson.title || 'درس جدید'}</bdi>
                </span>
                {lesson.duration > 0 && <small dir="ltr">{duration(lesson.duration)}</small>}
              </button>
              <button
                className="icon"
                disabled={uploading || !i}
                aria-label={'انتقال درس ' + fa(i + 1) + ' به بالا'}
                onClick={() => move(i, -1)}
              >
                <ArrowUp />
              </button>
              <button
                className="icon"
                disabled={uploading || i + 1 === draft.lessons.length}
                aria-label={'انتقال درس ' + fa(i + 1) + ' به پایین'}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </button>
            </div>
            {expanded === lesson.id && (
              <div className="cm-detail stack">
                <label>
                  عنوان درس
                  <input
                    id="cm-lesson-title"
                    dir="auto"
                    maxLength={120}
                    value={lesson.title}
                    disabled={uploading}
                    onChange={(e) => editLesson(lesson.id, { title: e.target.value })}
                  />
                </label>
                <label>
                  توضیحات درس
                  <textarea
                    rows={2}
                    dir="auto"
                    maxLength={2000}
                    value={lesson.description}
                    onChange={(e) => editLesson(lesson.id, { description: e.target.value })}
                  />
                </label>
                <input
                  hidden
                  ref={fileInput}
                  type="file"
                  aria-label="انتخاب ویدئو"
                  accept="video/mp4,video/webm,.mp4,.webm"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void upload(lesson, file)
                  }}
                />
                {uploading ? (
                  <div className="meter" role="status">
                    <progress aria-label="بارگذاری ویدئو" value={percent} max={100} />
                    <b>{fa(Math.round(percent))}٪</b>
                    <button
                      className="icon danger"
                      aria-label="لغو بارگذاری"
                      onClick={() => controller.current?.abort()}
                    >
                      <X />
                    </button>
                  </div>
                ) : (
                  <div className="cm-media">
                    <button
                      className="secondary"
                      disabled={disabled}
                      onClick={() => fileInput.current?.click()}
                    >
                      <Upload aria-hidden /> {lesson.media ? 'جایگزینی ویدئو' : 'انتخاب ویدئو'}
                    </button>
                    <small>MP4 یا WebM تا ۱ گیگابایت</small>
                  </div>
                )}
                <div className="cm-line">
                  {lesson.media && !uploading && (
                    <button
                      className="link"
                      aria-expanded={preview === lesson.media}
                      onClick={() => setPreview(preview === lesson.media ? '' : lesson.media)}
                    >
                      <CirclePlay aria-hidden />{' '}
                      {preview === lesson.media ? 'بستن پخش' : 'پیش‌نمایش ویدئو'}
                    </button>
                  )}
                  <button
                    className="icon danger"
                    disabled={uploading}
                    aria-label="حذف درس"
                    onClick={() => (lesson.media ? setConfirm('remove') : remove())}
                  >
                    <Trash2 />
                  </button>
                </div>
                {lesson.media && preview === lesson.media && (
                  <video
                    controls
                    playsInline
                    preload="metadata"
                    aria-label={lesson.title}
                    src={videoUrl(lesson.media, 'admin')}
                    onError={() => setError('ویدئو پخش نشد. اتصال و فرمت فایل را بررسی کنید.')}
                  />
                )}
              </div>
            )}
          </section>
        ))}
        <Enrollment
          students={students}
          enabledIds={enabledIds}
          selected={draft.studentIds}
          change={(studentIds) => update({ studentIds })}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={draft.published}
            disabled={!draft.lessons.length}
            onChange={(e) => update({ published: e.target.checked })}
          />
          انتشار دوره
        </label>
        <small>
          {draft.published
            ? draft.studentIds.length
              ? 'فقط دانش‌آموزان انتخاب‌شده این دوره را می‌بینند.'
              : 'هنوز دانش‌آموزی برای تماشای دوره انتخاب نشده است.'
            : 'پیش‌نویس فقط برای شما نمایش داده می‌شود.'}
        </small>
      </div>
      {replacing && !confirm && (
        <p className="warning">با ذخیرهٔ دوره، پیشرفت درس‌هایی که ویدئویشان عوض شده از نو شروع می‌شود.</p>
      )}
      {disabled && <p className="warning">برای ذخیره، اتصال و همگام‌سازی پنل را بررسی کنید.</p>}
      <div className="cm-footer" ref={footer}>
        {confirm ? (
          <>
            <p>
              {confirm === 'delete' && (
                <>
                  دورهٔ «<bdi>{initial.title}</bdi>» با ویدئوها و سوابق تماشای آن برای همیشه حذف می‌شود.
                  مطمئنید؟
                </>
              )}
              {confirm === 'remove' &&
                'با ذخیرهٔ دوره، ویدئو و پیشرفت دانش‌آموزان در این درس حذف می‌شود. درس را حذف می‌کنید؟'}
              {confirm === 'leave' && 'تغییرات ذخیره نشده‌اند. بدون ذخیره خارج می‌شوید؟'}
            </p>
            <div className="pair">
              <button className="secondary" onClick={() => setConfirm(undefined)}>
                انصراف
              </button>
              <button
                className="primary destructive"
                disabled={disabled && confirm !== 'leave'}
                onClick={() =>
                  confirm === 'remove' ? remove() : confirm === 'delete' ? void submit(true) : close()
                }
              >
                {confirm === 'leave' ? 'خروج بدون ذخیره' : 'تأیید حذف'}
              </button>
            </div>
          </>
        ) : (
          <div className="cm-line">
            {initial.version && (
              <button
                className="icon danger"
                disabled={disabled || busy}
                aria-label="حذف دوره"
                title="حذف دوره"
                onClick={() => setConfirm('delete')}
              >
                <Trash2 />
              </button>
            )}
            <button className="secondary" disabled={busy} onClick={cancel}>
              انصراف
            </button>
            <button className="primary" disabled={disabled || busy} onClick={() => void submit()}>
              {saving ? 'در حال ذخیره…' : 'ذخیره دوره'}
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}

function CourseProgress({
  course,
  students,
  catalog,
  close,
}: {
  course: Course
  students: Student[]
  catalog: AdminCatalog
  close: () => void
}) {
  const members = students.filter((s) => course.studentIds.includes(s.id))
  const ids = new Set(course.lessons.map((l) => l.id))
  const counts = new Map<string, number>()
  for (const p of catalog.progress) {
    if (p.completed && ids.has(p.lessonId)) counts.set(p.studentId, (counts.get(p.studentId) || 0) + 1)
  }

  return (
    <Modal title="پیشرفت دانش‌آموزان" close={close} busy={false} error="">
      <strong>
        <bdi>{course.title}</bdi>
      </strong>
      {!members.length && <Empty>هنوز دانش‌آموزی برای دوره انتخاب نشده است.</Empty>}
      {members.map((s) => {
        const done = counts.get(s.id) || 0
        return (
          <div className="row cm-report" key={s.id}>
            <Person s={s} sub={catalog.enabledIds.includes(s.id) ? undefined : 'پنل غیرفعال'} />
            <div>
              <small>
                {fa(done)} از {fa(ids.size)} درس
              </small>
              <progress max={Math.max(ids.size, 1)} value={done} aria-label={'پیشرفت ' + s.name} />
            </div>
          </div>
        )
      })}
    </Modal>
  )
}

export function CourseManager({ data, disabled }: Props) {
  const [catalog, setCatalog] = useState<AdminCatalog>()
  const [request, setRequest] = useState(0)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(0)
  const [editing, setEditing] = useState<Course>()
  const [report, setReport] = useState<Course>()

  useEffect(() => {
    if (disabled) return
    let current = true
    setError('')
    loadCourses()
      .then((result) => {
        if (current) setCatalog(result)
      })
      .catch((reason) => {
        if (current) setError(message(reason))
      })
    return () => {
      current = false
    }
  }, [request, disabled])

  useEffect(() => {
    const timeout = setTimeout(() => setStatus(''), 3500)
    return () => clearTimeout(timeout)
  }, [status])

  function refresh() {
    setCatalog(undefined)
    setRequest((value) => value + 1)
  }
  if (!catalog)
    return (
      <section className="card">
        <Empty>
          {disabled ? (
            'برای مدیریت دوره‌ها به اینترنت وصل شوید و پنل را همگام کنید.'
          ) : error ? (
            <div className="stack">
              <p role="alert">{error}</p>
              <button className="secondary" onClick={refresh}>
                <RefreshCw aria-hidden /> تلاش دوباره
              </button>
            </div>
          ) : (
            <span role="status">در حال دریافت دوره‌ها…</span>
          )}
        </Empty>
      </section>
    )

  const students = data.students.filter((s) => !s.archived)
  const results = catalog.courses.filter(
    (c) =>
      (!filter || (filter === 1) === c.published) &&
      c.title.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const add = (
    <button className="primary" disabled={disabled} onClick={() => setEditing(blankCourse())}>
      <Plus aria-hidden /> دوره جدید
    </button>
  )
  return (
    <div className="cm-library">
      {disabled && <p className="warning">برای تغییر دوره‌ها، اتصال و همگام‌سازی پنل را بررسی کنید.</p>}
      {error && <p role="alert">{error}</p>}
      {status && (
        <div role="status" className="toast">
          {status}
        </div>
      )}
      {!catalog.courses.length ? (
        <section className="card cm-start">
          <div className="cm-play">
            <ListVideo aria-hidden />
          </div>
          <h2>اولین دورهٔ ضبط‌شده را بسازید</h2>
          <p className="muted">
            ویدئوهای آموزشی را به‌ترتیب درس‌ها بچینید و دوره را برای دانش‌آموزان دلخواهتان منتشر کنید.
          </p>
          {add}
        </section>
      ) : (
        <>
          <div className="cm-toolbar">
            <div className="search">
              <Search aria-hidden />
              <input
                type="search"
                aria-label="جست‌وجوی دوره"
                placeholder="جست‌وجوی دوره"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="segments">
              {['همه', 'منتشرشده', 'پیش‌نویس'].map((text, i) => (
                <button key={text} aria-pressed={i === filter} onClick={() => setFilter(i)}>
                  {text}
                </button>
              ))}
            </div>
            <button
              className="icon"
              aria-label="به‌روزرسانی دوره‌ها"
              title="به‌روزرسانی دوره‌ها"
              disabled={disabled}
              onClick={refresh}
            >
              <RefreshCw />
            </button>
            {add}
          </div>
          {!results.length && <Empty>دوره‌ای پیدا نشد.</Empty>}
          <div className="cm-list">
            {results.map((course) => {
              const seconds = course.lessons.reduce((sum, l) => sum + l.duration, 0)
              return (
                <article key={course.id} className="card cm-item">
                  <div className="cm-line">
                    <div className="cm-play">
                      <ListVideo aria-hidden />
                    </div>
                    <span className={course.published ? 'success' : 'muted'}>
                      {course.published ? 'منتشرشده' : 'پیش‌نویس'}
                    </span>
                  </div>
                  <h2>
                    <bdi>{course.title}</bdi>
                  </h2>
                  {course.description && <p className="muted">{course.description}</p>}
                  <div className="cm-facts">
                    <span>
                      <FileVideo aria-hidden /> {fa(course.lessons.length)} درس
                    </span>
                    {!!seconds && (
                      <span>
                        <Clock3 aria-hidden /> {fa(Math.ceil(seconds / 60))} دقیقه
                      </span>
                    )}
                    <span>
                      <Users aria-hidden /> {fa(course.studentIds.length)} نفر
                    </span>
                  </div>
                  <div className="cm-line">
                    <button className="secondary" disabled={disabled} onClick={() => setEditing(course)}>
                      <Pencil aria-hidden /> ویرایش دوره
                    </button>
                    <button className="link" onClick={() => setReport(course)}>
                      <ChartNoAxesColumn aria-hidden /> پیشرفت
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </>
      )}
      {editing && (
        <CourseEditor
          initial={editing}
          students={students}
          enabledIds={catalog.enabledIds}
          disabled={disabled}
          close={() => setEditing(undefined)}
          saved={(next, notice) => {
            setCatalog(next)
            setEditing(undefined)
            setQuery('')
            setFilter(0)
            setStatus(notice)
          }}
        />
      )}
      {report && (
        <CourseProgress
          course={report}
          students={students}
          catalog={catalog}
          close={() => setReport(undefined)}
        />
      )}
    </div>
  )
}
