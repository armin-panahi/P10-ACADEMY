import { useCallback, useEffect, useRef, useState } from 'react'
import type { Data, Lesson, Payment, Student, Learning } from './model'

type Profile = Pick<
  Student,
  'id' | 'name' | 'subject' | 'fee' | 'start' | 'slots' | 'online' | 'meeting'
> & {
  learning?: Pick<Learning, 'level' | 'topics'>
}
type PortalData = { students: [Profile]; lessons: Lesson[]; payments: Omit<Payment, 'note'>[] }

// Use the teacher dashboard's recurring schedule and allocation rules without
// requesting private fields, opening IndexedDB or persisting a student profile.
function records({ students: [s], lessons, payments }: PortalData): Data {
  return {
    students: [
      {
        ...s,
        age: null,
        archived: false,
        phone: '',
        grade: '',
        learning: s.learning && { ...s.learning, projects: '', notes: '', strengths: '', focus: '' },
      },
    ],
    lessons,
    payments: payments.map((p) => ({ ...p, note: '' })),
  }
}

type Action = 'studentLogin' | 'studentSession' | 'studentLogout'
const signingOut = 'p10-student-signing-out'
const changed = 'p10-student-session-changed'

export function useStudent() {
  const [data, setData] = useState<(Data & { courseKey?: string }) | null>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const active = useRef<AbortController | null>(null)
  const hadSession = useRef(false)
  const run = useCallback(async (action: Action, code?: string) => {
    if (active.current) return
    if (action === 'studentLogout') {
      hadSession.current = false
      localStorage.setItem(signingOut, '1')
      setData(null)
    }
    if (localStorage.getItem(signingOut)) action = 'studentLogout'
    const controller = new AbortController()
    active.current = controller
    const timer = setTimeout(() => controller.abort(), 15000)
    setBusy(true)
    setError('')
    try {
      const result = await fetch('/api/academy', {
        method: 'POST',
        cache: 'no-store',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, code: action === 'studentLogin' ? code : undefined }),
      })
      if (active.current !== controller) return
      if (result.status === 401 || result.status === 429) {
        setData(null)
        setUnavailable(false)
        if (result.status === 429) setError('تعداد تلاش‌ها زیاد است. ده دقیقه دیگر دوباره امتحان کن.')
        else if (action === 'studentLogin')
          setError('کد ورود معتبر نیست. کد را بررسی کن یا از مدرس کد جدید بگیر.')
        else if (hadSession.current) setError('نشست پایان یافت یا دسترسی تغییر کرد. دوباره وارد شو.')
        hadSession.current = false
        return
      }
      if (!result.ok) throw new Error()
      const body = await result.json()
      if (active.current !== controller) return
      if (action === 'studentLogout') {
        localStorage.removeItem(signingOut)
        setData(null)
      } else {
        setData({ ...records(body.data), courseKey: body.courseKey })
        hadSession.current = true
        if (action === 'studentLogin') localStorage.setItem(changed, crypto.randomUUID())
      }
      setUnavailable(false)
    } catch {
      if (active.current !== controller) return
      setData(null)
      setUnavailable(true)
      setError(
        action === 'studentLogout'
          ? 'برای تکمیل خروج دوباره به اینترنت وصل شو.'
          : 'دریافت اطلاعات ممکن نشد. اتصال اینترنت را بررسی کن.',
      )
    } finally {
      clearTimeout(timer)
      if (active.current === controller) {
        active.current = null
        setBusy(false)
      }
    }
  }, [])

  useEffect(() => {
    function clear() {
      active.current?.abort()
      active.current = null
      setData(null)
      setBusy(false)
    }
    function onStorage(event: StorageEvent) {
      if (event.key === signingOut && event.newValue) {
        hadSession.current = false
        clear()
      }
      if (event.key === changed && event.newValue) {
        clear()
        void run('studentSession')
      }
    }
    function resume(e: PageTransitionEvent) {
      if (e.persisted) void run('studentSession')
    }
    function offline() {
      clear()
      setUnavailable(true)
      setError('برای دیدن پرونده باید به اینترنت وصل باشی.')
    }
    function online() {
      void run('studentSession')
    }
    void run('studentSession')
    window.addEventListener('pagehide', clear)
    window.addEventListener('pageshow', resume)
    window.addEventListener('storage', onStorage)
    window.addEventListener('offline', offline)
    window.addEventListener('online', online)
    return () => {
      active.current?.abort()
      active.current = null
      window.removeEventListener('pagehide', clear)
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', online)
    }
  }, [run])

  const signedIn = Boolean(data)
  useEffect(() => {
    if (!signedIn) return
    const refresh = () => {
      if (!document.hidden) void run('studentSession')
    }
    const timer = setInterval(refresh, 90000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [signedIn, run])
  return { data, busy, error, unavailable, run }
}
