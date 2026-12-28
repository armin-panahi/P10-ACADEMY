import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  ListVideo,
  MonitorPlay,
  Play,
  RefreshCw,
  RotateCcw,
} from 'lucide-react'
import { loadStudentCourses, saveProgress, videoUrl, type StudentCourse } from './courses'
import { fa } from './dates'
import './student-courses.css'

type Lesson = StudentCourse['lessons'][number]
type Progress = Pick<Lesson, 'id' | 'position' | 'completed' | 'media'>

// Keep writes ordered through tab switches and let a fresh view wait for a
// final pause or navigation save. No course contents are cached on the device.
const pending = new Map<string, Promise<void>>()

function time(seconds: number) {
  const parts = [Math.floor(seconds / 60) % 60, Math.floor(seconds % 60)]
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600))
  return <bdi dir="ltr">{fa(parts.map((n) => String(n).padStart(2, '0')).join(':'))}</bdi>
}

function resumeLesson(lessons: Lesson[]) {
  const unfinished = lessons.filter((item) => !item.completed)
  return unfinished.sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? lessons[0]!
}

function Meter({ lessons }: { lessons: Lesson[] }) {
  const count = lessons.filter((item) => item.completed).length
  return (
    <div className="sp-progress sc-meter">
      <progress value={count} max={lessons.length} aria-label="پیشرفت دوره" />
      <b>
        {fa(count)} از {fa(lessons.length)} درس
      </b>
    </div>
  )
}

function Library({ courses, select }: { courses: StudentCourse[]; select: (id: string) => void }) {
  if (!courses.length)
    return (
      <div className="sp-card sc-empty">
        <MonitorPlay aria-hidden />
        <h2>هنوز دوره‌ای نداری</h2>
        <p>وقتی مدرس دوره‌ای را برایت فعال کند، ویدئوهایش را اینجا می‌بینی.</p>
      </div>
    )
  return (
    <div className="sp-grid sc-library">
      {courses.map((course) => {
        const { lessons } = course
        const current = resumeLesson(lessons)
        const finished = lessons.every((item) => item.completed)
        const started = lessons.some((item) => item.completed || item.position > 0)
        const duration =
          lessons.every((item) => item.duration > 0) &&
          lessons.reduce((sum, item) => sum + item.duration, 0)
        return (
          <section className="sp-card sc-tile" key={course.id}>
            <div className="sc-intro">
              <span className="sc-icon">
                <MonitorPlay aria-hidden />
              </span>
              <div>
                <h2>
                  <bdi>{course.title}</bdi>
                </h2>
                <small>
                  {fa(lessons.length)} درس ویدئویی{duration ? <> · {time(duration)}</> : null}
                </small>
              </div>
            </div>
            {course.description && (
              <p className="sc-excerpt" dir="auto">
                {course.description}
              </p>
            )}
            <Meter lessons={lessons} />
            <footer>
              <button className="primary" onClick={() => select(current.id)}>
                {finished ? <RotateCcw /> : <Play />}
                {finished ? 'مرور دوره' : started ? 'ادامه یادگیری' : 'شروع دوره'}
              </button>
              {finished ? (
                <span className="sp-tag sp-done">
                  <Check /> تکمیل شده
                </span>
              ) : (
                <div className="sp-text">
                  <small>
                    درس {fa(lessons.indexOf(current) + 1)}
                    {current.position > 0 && <> · از {time(current.position)}</>}
                  </small>
                  <strong dir="auto">{current.title}</strong>
                </div>
              )}
            </footer>
          </section>
        )
      })}
    </div>
  )
}

function VideoLesson({
  lesson,
  next,
  record,
}: {
  lesson: Lesson
  next?: () => void
  record: (progress: Progress) => void
}) {
  const player = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  const latest = useRef<Progress>({
    id: lesson.id,
    media: lesson.media,
    position: lesson.position,
    completed: lesson.completed,
  })
  const lastWrite = useRef(Date.now())
  const seekTimer = useRef<number | undefined>(undefined)

  const checkpoint = useCallback(
    (video: HTMLVideoElement, completed = latest.current.completed) => {
      clearTimeout(seekTimer.current)
      const prior = latest.current
      const position = video.ended
        ? 0
        : video.readyState && !video.error
          ? Math.floor(video.currentTime)
          : prior.position
      if (position === prior.position && completed === prior.completed) return
      lastWrite.current = Date.now()
      latest.current = { ...prior, position, completed }
      record(latest.current)
    },
    [record],
  )

  useLayoutEffect(() => {
    const video = player.current!
    video.focus({ preventScroll: true })
    // Keep the native controls above the navigation on a phone turned sideways.
    const landscape = window.matchMedia('(orientation: landscape) and (max-height: 500px)')
    const fitPlayer = () => {
      if (landscape.matches && video.getBoundingClientRect().bottom > 0) {
        video.scrollIntoView({ block: 'start' })
      }
    }
    fitPlayer()
    landscape.addEventListener('change', fitPlayer)
    const flush = () => checkpoint(video)
    const hide = () => {
      if (document.hidden) flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', hide)
    return () => {
      landscape.removeEventListener('change', fitPlayer)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', hide)
      flush()
      video.pause()
    }
  }, [checkpoint])

  return (
    <section className="sp-card sc-viewer">
      <video
        ref={player}
        controls
        controlsList="nodownload"
        playsInline
        preload="metadata"
        dir="ltr"
        aria-label={lesson.title}
        src={videoUrl(lesson.media, 'student')}
        onLoadedMetadata={({ currentTarget: video }) => {
          const position = latest.current.position
          if (position > 0 && position < video.duration) video.currentTime = position
        }}
        onTimeUpdate={({ currentTarget: video }) => {
          if (!video.paused && Date.now() - lastWrite.current >= 60000) checkpoint(video)
        }}
        onPause={({ currentTarget: video }) => {
          if (!video.ended) checkpoint(video)
        }}
        onSeeked={({ currentTarget: video }) => {
          // A single scrub can emit several seeked events on mobile.
          clearTimeout(seekTimer.current)
          if (video.paused && !video.ended) {
            seekTimer.current = window.setTimeout(() => {
              if (video.paused && !video.ended) checkpoint(video)
            }, 750)
          }
        }}
        onEnded={({ currentTarget: video }) => checkpoint(video, true)}
        onError={() => setFailed(true)}
      />
      {failed && (
        <div className="sc-alert" role="alert">
          پخش ویدئو ممکن نشد. اتصال اینترنت و دسترسی به دوره را بررسی کن.
          <button
            onClick={() => {
              setFailed(false)
              player.current?.load()
            }}
          >
            <RefreshCw /> تلاش دوباره
          </button>
        </div>
      )}
      <h2 aria-live="polite">
        <bdi>{lesson.title}</bdi>
      </h2>
      {lesson.description && <p dir="auto">{lesson.description}</p>}
      <footer>
        <button
          className="secondary"
          aria-pressed={lesson.completed}
          onClick={() => checkpoint(player.current!, !lesson.completed)}
        >
          {lesson.completed ? (
            <>
              <CircleCheck /> لغو تکمیل درس
            </>
          ) : (
            <>
              <Check /> تکمیل درس
            </>
          )}
        </button>
        {next && (
          <button className="primary" onClick={next}>
            درس بعدی <ArrowLeft />
          </button>
        )}
      </footer>
    </section>
  )
}

export function StudentCourses({ studentId }: { studentId: string }) {
  const [courses, setCourses] = useState<StudentCourse[] | null>()
  const [selected, setSelected] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState<Progress[]>([])
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let live = true
    setCourses(undefined)
    async function load() {
      if (pending.size) await Promise.allSettled(pending.values())
      if (!live) return
      try {
        const result = await loadStudentCourses(studentId)
        if (live) setCourses(result.filter((course) => course.lessons.length))
      } catch {
        if (live) setCourses(null)
      }
    }
    void load()
    return () => {
      live = false
    }
  }, [attempt, studentId])

  const record = useCallback(
    (progress: Progress) => {
      const { id, position, completed } = progress
      const updatedAt = Date.now()
      setCourses(
        (all) =>
          all &&
          all.map((course) => ({
            ...course,
            lessons: course.lessons.map((item) =>
              item.id === id ? { ...item, ...progress, updatedAt } : item,
            ),
          })),
      )
      setFailed((items) => items.filter((item) => item.id !== id))
      const key = studentId + ':' + id
      const write = () => saveProgress(id, position, completed, studentId, progress.media)
      const previous = pending.get(key)
      const job = previous ? previous.then(write, write) : write()
      pending.set(key, job)
      job
        .catch(() => {
          if (pending.get(key) === job) setFailed((items) => [...items, progress])
        })
        .finally(() => {
          if (pending.get(key) === job) pending.delete(key)
        })
    },
    [studentId],
  )

  useLayoutEffect(() => {
    const item = list.current?.querySelector<HTMLElement>('[aria-current]')
    if (list.current && item) list.current.scrollTop = item.offsetTop - list.current.clientHeight / 3
  }, [selected])

  function select(id: string) {
    setSelected(id)
    window.scrollTo(0, 0)
  }

  if (courses === undefined)
    return (
      <div role="status" className="sp-card sc-empty">
        در حال دریافت دوره‌ها…
      </div>
    )
  if (!courses)
    return (
      <div className="sc-alert" role="alert">
        دوره‌ها دریافت نشدند.
        <button onClick={() => setAttempt((n) => n + 1)}>
          <RefreshCw /> تلاش دوباره
        </button>
      </div>
    )
  const course = courses.find((c) => c.lessons.some((item) => item.id === selected))
  const index = course?.lessons.findIndex((item) => item.id === selected) ?? -1
  const next = course?.lessons[index + 1]
  return (
    <>
      {failed.length > 0 && (
        <div className="sc-alert" role="alert">
          پیشرفتت ذخیره نشد.
          <button onClick={() => failed.forEach(record)}>
            <RefreshCw /> ذخیره دوباره
          </button>
        </div>
      )}
      {course ? (
        <div className="sc-detail">
          <div className="sc-top">
            <button className="link" onClick={() => select('')}>
              <ArrowRight /> همه دوره‌ها
            </button>
            <h2>
              <bdi>{course.title}</bdi>
            </h2>
          </div>
          <div className="sc-grid">
            <VideoLesson
              key={selected}
              lesson={course.lessons[index]!}
              next={next ? () => select(next.id) : undefined}
              record={record}
            />
            <section className="sp-card sc-playlist">
              <header>
                <h2>
                  <ListVideo /> فهرست درس‌ها
                </h2>
              </header>
              <Meter lessons={course.lessons} />
              <div ref={list} className="sc-list">
                {course.lessons.map((item, i) => (
                  <button
                    className="sp-row"
                    key={item.id}
                    aria-current={i === index ? 'step' : undefined}
                    onClick={() => select(item.id)}
                  >
                    <span className="sp-number">{fa(i + 1)}</span>
                    <span className="sp-text">
                      <strong>
                        <bdi>{item.title}</bdi>
                      </strong>
                      <small>
                        {item.completed ? (
                          'تکمیل شده'
                        ) : item.position > 0 ? (
                          <>ادامه از {time(item.position)}</>
                        ) : null}
                        {item.duration > 0 && (
                          <>
                            {(item.completed || item.position > 0) && ' · '}
                            {time(item.duration)}
                          </>
                        )}
                      </small>
                    </span>
                    {item.completed ? <CircleCheck /> : i === index ? <Play /> : null}
                  </button>
                ))}
              </div>
              {course.description && (
                <details>
                  <summary>درباره دوره</summary>
                  <p dir="auto">{course.description}</p>
                </details>
              )}
            </section>
          </div>
        </div>
      ) : (
        <Library courses={courses} select={select} />
      )}
    </>
  )
}
