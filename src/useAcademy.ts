import { useEffect, useRef, useState } from 'react'
import { hasNewLessonCollision } from '../server/validate.mjs'
import { backupKey, type BackupKey } from './backup'
import {
  deleteCopy,
  OfflineConflict,
  readCopy,
  unlockCopy,
  writeCopy,
  type LocalCopy,
  type OfflineSnapshot as Snapshot,
} from './offline-store'
import { pendingResolution, reconciliation } from './reconcile'
import { mergeOffline, mergeSave } from './merge-save'
import { usePwa } from './install'
import type { SecurityAction } from './Settings'
import type { Data } from './model'

const offline = Symbol('offline')
const logoutFlag = 'p10-signing-out'
type Fault = '' | 'offline' | 'conflict' | 'device' | 'stale'
type SaveOptions = { strict?: boolean; onRebase?: (before?: Data) => void }
async function request(body?: object): Promise<Snapshot> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch('/api/academy', {
      cache: 'no-store',
      signal: controller.signal,
      ...(body && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    })
    if (!response.ok) {
      if (response.status === 502 || response.status === 504) throw offline
      if (response.status === 403) throw (await response.json()).error
      throw response.status
    }
    const result = await response.json()
    if (!result.data && !result.ok) throw 503
    return result
  } catch (e) {
    if (e instanceof TypeError || controller.signal.aborted) throw offline
    throw e
  } finally {
    clearTimeout(timer)
  }
}
async function session() {
  if (localStorage.getItem(logoutFlag)) {
    await request({ action: 'logout' })
    localStorage.removeItem(logoutFlag)
    throw 401
  }
  return request()
}

function message(code: unknown) {
  if (code instanceof OfflineConflict) return code.message
  if (code instanceof Error && code.name === 'Error') return code.message
  switch (code) {
    case 400:
      return 'اطلاعات کامل نیست. فیلدها را بررسی کنید.'
    case 'wrong_code':
      return 'کد درست نیست یا استفاده شده است. کد بعدی را وارد کنید.'
    case 'wrong_password':
      return 'رمز ورود فعلی درست نیست.'
    case 401:
      return 'رمز عبور درست نیست.'
    case 409:
      return 'اطلاعات این صفحه قدیمی است. پیش از تازه‌سازی، ورودی‌های فرم را کپی کنید.'
    case 413:
      return 'حجم اطلاعات از ظرفیت ذخیره‌سازی بیشتر است.'
    case 422:
      return 'این دانش‌آموز در همین تاریخ و ساعت جلسه دارد. همان جلسه را ویرایش کنید.'
    case 429:
      return 'تعداد تلاش‌ها زیاد است. ده دقیقه دیگر دوباره امتحان کنید.'
    case 503:
      return 'سرویس ذخیره‌سازی یا تنظیمات ورود در دسترس نیست.'
    case offline:
      return 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.'
    default:
      return 'عملیات انجام نشد. اتصال و فضای ذخیره‌سازی دستگاه را بررسی کنید.'
  }
}

export function useAcademy() {
  const { online } = usePwa()
  const [state, setState] = useState<Snapshot | null>()
  const [copy, setCopy] = useState<LocalCopy>()
  const [key, setKey] = useState<BackupKey>()
  const [error, setError] = useState('')
  const [freshLogin, setFreshLogin] = useState(false)
  const [factor, setFactor] = useState(false)
  const [fault, setFault] = useState<Fault>('')
  const [comparison, setComparison] = useState<Snapshot>()
  const [syncEpoch, setSyncEpoch] = useState(0)
  const [busy, setBusy] = useState(false)
  const [storageFailed, setStorageFailed] = useState(false)
  const pending = useRef(false)
  const disconnected = fault === 'offline'
  const locked = Boolean(copy && !key && (state || disconnected))

  useEffect(() => {
    let active = true
    Promise.allSettled([readCopy(), session()]).then(([local, remote]) => {
      if (!active) return
      if (local.status === 'fulfilled') setCopy(local.value)
      else setStorageFailed(true)
      if (remote.status === 'fulfilled') {
        setState(local.status === 'rejected' ? null : remote.value)
      } else {
        setState(null)
        const code = remote.reason
        if (code === offline || code === 503) setFault('offline')
        if (code !== 401 && code !== offline) setError(message(code))
      }
    })
    function signOut(e: StorageEvent) {
      if (e.key === logoutFlag && e.newValue) location.reload()
    }
    window.addEventListener('storage', signOut)
    return () => {
      active = false
      window.removeEventListener('storage', signOut)
    }
  }, [])

  function fail(e: unknown) {
    if (e === 401) {
      setComparison(undefined)
      setState(null)
      setFreshLogin(false)
      setKey(undefined)
      setFault('')
      setFactor(false)
      setError('نشست شما تمام شد. دوباره وارد شوید.')
    } else {
      if (e instanceof OfflineConflict) setFault('device')
      if (e === offline || e === 503) setFault('offline')
      if (e === 409) setFault(copy?.pending ? 'conflict' : 'stale')
      setError(message(e))
    }
  }

  async function run(task: () => Promise<void>) {
    if (pending.current) return false
    pending.current = true
    setBusy(true)
    setError('')
    try {
      await task()
      return true
    } catch (e) {
      fail(e)
      return false
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  async function cache(next: Snapshot, secret: BackupKey, previous?: LocalCopy) {
    const saved = await writeCopy(next, secret, false, previous?.id)
    setCopy(saved)
  }
  // The server write has completed. Never ask the teacher to repeat a payment
  // if only the local acknowledgement failed.
  async function accepted(next: Snapshot, secret = key, previous = copy) {
    setComparison(undefined)
    setState(next)
    setFault('')
    if (!secret) return
    try {
      await cache(next, secret, previous)
    } catch {
      setFault('device')
      setError(
        'سرور به‌روز است، اما نسخهٔ این دستگاه تغییر کرده یا فضای کافی ندارد. برنامه را دوباره باز کنید.',
      )
    }
  }
  async function reconcile(
    local: Snapshot,
    remote: Snapshot,
    secret: BackupKey | undefined,
    previous: LocalCopy | undefined,
    opening = false,
  ) {
    if (previous?.pending) {
      const merged = pendingResolution(local, remote)
      if ((await readCopy())?.id !== previous.id) throw new OfflineConflict()
      if (merged === 'conflict') {
        setState(local)
        setComparison(remote)
        setFault('conflict')
        return
      }
      if (merged !== 'applied') {
        try {
          remote = await request({ action: 'save', data: merged, revision: remote.revision })
        } catch (e) {
          // Don't retry a racing write. Preserve the encrypted draft until
          // the teacher can inspect the new revision or retry explicitly.
          if (e === 409) setComparison(await session())
          throw e
        }
      }
      if (JSON.stringify(local.data) !== JSON.stringify(remote.data)) setSyncEpoch((v) => v + 1)
      await accepted(remote, secret, previous)
      return
    }
    const decision = reconciliation(local, remote, false)
    if (decision === 'download' && !opening) {
      setState(local)
      setFault('stale')
      return
    }
    if (decision === 'current' && local.revision === remote.revision) {
      setState(local)
      setFault('')
      return
    }
    await accepted(remote, secret, previous)
  }
  function retry() {
    return run(async () => {
      const remote = await session()
      if (!state || locked) {
        setState(storageFailed && !freshLogin ? null : remote)
        setFault('')
      } else await reconcile(state, remote, key, copy)
    })
  }
  // Retry on reconnection/resume, never on a loop after a validation or revision error.
  const resume = useRef(retry)
  useEffect(() => {
    resume.current = retry
  })
  useEffect(() => {
    if (state === undefined) return
    const wake = () => {
      if (
        navigator.onLine &&
        document.visibilityState === 'visible' &&
        !document.querySelector('dialog[open] form') &&
        (fault === 'offline' || (!fault && copy?.pending && key))
      )
        void resume.current()
    }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    return () => {
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
    }
  }, [state, fault, copy, key])
  // A page launched without a network may never receive an online event.
  // Probe only while disconnected, backing off on prolonged outages.
  useEffect(() => {
    if (!online) setFault((previous) => previous || 'offline')
  }, [online])
  useEffect(() => {
    if (!disconnected || state === undefined) return
    let delay = 3000
    let timer: number
    let stopped = false
    async function probe() {
      if (
        document.visibilityState === 'visible' &&
        !pending.current &&
        !document.querySelector('dialog[open] form')
      )
        await resume.current()
      if (stopped) return
      delay = Math.min(delay * 2, 60000)
      timer = window.setTimeout(probe, delay)
    }
    timer = window.setTimeout(probe, delay)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [disconnected, state === undefined])

  function login(password: string, code: string) {
    return run(async () => {
      try {
        if (localStorage.getItem(logoutFlag))
          await session().catch((e) => {
            if (e !== 401) throw e
          })
        const next = await request({ action: 'login', password, code })
        setState(next)
        setFreshLogin(true)
        setFactor(false)
        setFault('')
      } catch (e) {
        if (e === 428) {
          setFactor(true)
          return
        }
        if (e === 401) {
          setError(message(e))
          return
        }
        throw e
      }
    })
  }
  function unlock(password: string) {
    return run(async () => {
      if (!copy) return
      const { snapshot, key: secret } = await unlockCopy(copy, password)
      if ((await readCopy())?.id !== copy.id) throw new OfflineConflict()
      setKey(secret)
      setState(snapshot)
      if (!disconnected) await reconcile(snapshot, await session(), secret, copy, true)
    })
  }
  function enable(password: string) {
    return run(async () => {
      if (!state || copy || storageFailed) throw new OfflineConflict()
      const secret = await backupKey(password)
      await cache(state, secret)
      setKey(secret)
    })
  }
  function disable() {
    return run(async () => {
      if (locked && !freshLogin) throw new Error('ابتدا با حساب مدیر وارد شوید.')
      if (copy) await deleteCopy(copy.id)
      setKey(undefined)
      setCopy(undefined)
      setComparison(undefined)
      if (locked) location.reload()
    })
  }
  function adoptServer() {
    return run(async () => {
      const current = await session()
      if (comparison && JSON.stringify(current.data) !== JSON.stringify(comparison.data)) {
        setComparison(current)
        throw new Error('اطلاعات سرور دوباره تغییر کرده است. تفاوت‌ها را پیش از تأیید بررسی کنید.')
      }
      if (key && copy) await cache(current, key, copy)
      location.reload()
    })
  }
  function save(data: Data, options: SaveOptions = {}) {
    return run(async () => {
      if (!state || (fault && fault !== 'offline'))
        throw new Error('ابتدا وضعیت همگام‌سازی را بررسی کنید.')
      // Check before queueing an offline copy, which also updates the visible ledger.
      if (hasNewLessonCollision(state.data.lessons, data.lessons)) throw 422
      const canMerge = !options.strict && !copy?.pending
      const staged: Snapshot = {
        ...state,
        data,
        syncBase: options.strict ? undefined : copy?.pending ? state.syncBase : state.data,
      }
      let local: LocalCopy | undefined
      async function queue(snapshot: Snapshot, secret: BackupKey, previous: LocalCopy) {
        local = await writeCopy(snapshot, secret, true, previous.id)
        setCopy(local)
        setState(snapshot)
      }
      const upload = async (base: Snapshot, draft: Data, retry = true): Promise<Snapshot> => {
        try {
          return await request({ action: 'save', data: draft, revision: base.revision })
        } catch (e) {
          // A lost response is not permission to repeat a payment. Read it
          // back first. Only a definitive 409 permits one conditional retry.
          const uncertain = (e === offline || e === 503) && navigator.onLine
          if (e !== 409 && !uncertain) throw e
          const fresh = await session()
          if (local && (await readCopy())?.id !== local.id) throw new OfflineConflict()
          const merged = canMerge
            ? mergeSave(base.data, draft, fresh.data)
            : staged.syncBase
              ? mergeOffline(staged.syncBase, draft, fresh.data)
              : JSON.stringify(draft) === JSON.stringify(fresh.data)
                ? 'applied'
                : 'conflict'
          if (merged === 'applied') {
            options.onRebase?.()
            return fresh
          }
          if (uncertain || !retry || merged === 'conflict') {
            if (e === 409 && local) setComparison(fresh)
            throw e
          }
          if (key && local) await queue({ ...fresh, data: merged, syncBase: fresh.data }, key, local)
          // A combined draft may contain several earlier offline operations.
          // Undoing the last form must not silently roll those back as well.
          options.onRebase?.(canMerge ? fresh.data : undefined)
          return upload(fresh, merged, false)
        }
      }
      if (!key || !copy) {
        if (disconnected) throw new Error('اتصال قطع است. بعد از اتصال، همین فرم را دوباره ذخیره کنید.')
        await accepted(await upload(state, data))
        return
      }
      await queue(staged, key, copy)
      if (disconnected) return
      try {
        const next = await upload(state, data)
        await accepted(next, key, local)
      } catch (e) {
        if (e === 409) setFault('conflict')
        else fail(e)
      }
    })
  }
  function secure(action: SecurityAction, payload: object) {
    return run(async () => {
      if (!state || fault || copy?.pending)
        throw new Error('برای این کار ابتدا به سرور متصل شوید و تغییرات را همگام کنید.')
      await accepted(await request({ action, ...payload, revision: state.revision }))
    })
  }
  function logout(keepCopy = false) {
    const preserve = keepCopy || locked || disconnected || !!copy?.pending
    if (
      !preserve &&
      copy &&
      !confirm('با خروج، نسخهٔ آفلاین از این دستگاه حذف می‌شود. از حساب خارج می‌شوید؟')
    )
      return
    return run(async () => {
      if (!preserve && copy) await deleteCopy(copy.id)
      setState(null)
      setComparison(undefined)
      setKey(undefined)
      setFreshLogin(false)
      if (!preserve) setCopy(undefined)
      setFactor(false)
      setFault('')
      // No personal content is sent through storage events. Other tabs also drop their memory-only key.
      localStorage.setItem(logoutFlag, String(Date.now()))
      await request({ action: 'logout' })
      localStorage.removeItem(logoutFlag)
    })
  }
  return {
    state,
    freshLogin,
    login,
    factor,
    locked,
    unlock,
    busy,
    error,
    clear: () => setError(''),
    save,
    secure,
    logout,
    device: {
      copy,
      busy,
      fault,
      disconnected,
      syncEpoch,
      comparison: fault === 'conflict' && key ? comparison?.data : undefined,
      enable,
      disable,
      retry,
      lock: () => logout(true),
      adoptServer,
      storageFailed,
    },
  }
}
export type Device = ReturnType<typeof useAcademy>['device']
export type Save = ReturnType<typeof useAcademy>['save']
