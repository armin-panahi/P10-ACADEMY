import { useSyncExternalStore } from 'react'

type Choice = { outcome: 'accepted' | 'dismissed' }
type Installer = Event & { prompt: () => Promise<Choice | void>; userChoice: Promise<Choice> }
const standalone = window.matchMedia('(display-mode: standalone)')
let install: Installer | undefined
let registration: ServiceWorkerRegistration | undefined
let updating = false
const listeners = new Set<() => void>()
let state = {
  installed: standalone.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone,
  canInstall: false,
  ready: false,
  waiting: false,
  failed: false,
  online: navigator.onLine,
  applying: false,
}
function publish(changes: Partial<typeof state>) {
  state = { ...state, ...changes }
  for (const listener of listeners) listener()
}
function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}
const snapshot = () => state
export function usePwa() {
  return useSyncExternalStore(subscribe, snapshot)
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  install = event as Installer
  publish({ canInstall: true })
})
window.addEventListener('appinstalled', () => {
  install = undefined
  publish({ installed: true, canInstall: false })
})
standalone.addEventListener?.('change', () => publish({ installed: standalone.matches }))
window.addEventListener('online', () => publish({ online: true }))
window.addEventListener('offline', () => publish({ online: false }))

export async function installApp() {
  const request = install
  if (!request) return
  install = undefined
  publish({ canInstall: false })
  const choice = (await request.prompt()) ?? (await request.userChoice)
  return choice.outcome
}

export function setTheme(theme: 'dark' | 'light') {
  document.documentElement.dataset.theme = theme
  document
    .querySelector('meta[name=theme-color]')
    ?.setAttribute('content', theme === 'dark' ? '#10182a' : '#fcfbf9')
}

export async function checkUpdate() {
  if (!registration) throw new Error()
  await registration.update()
  return Boolean(registration.waiting || registration.installing)
}
export function applyUpdate() {
  const worker = registration?.waiting
  if (!worker || updating) return
  updating = true
  publish({ applying: true })
  worker.postMessage({ type: 'SKIP_WAITING' })
  window.setTimeout(() => {
    if (updating) {
      updating = false
      publish({ applying: false, failed: true })
    }
  }, 10000)
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const sw = navigator.serviceWorker
  sw.addEventListener('controllerchange', () => {
    // A different tab can accept an update. Never reload this tab's open forms on its behalf.
    if (updating) {
      updating = false
      window.location.reload()
    } else publish({ ready: true, waiting: false })
  })
  sw.addEventListener('message', (e) => {
    if (e.data?.type === 'OPEN_CALENDAR') {
      const url = new URL(location.href)
      if (url.searchParams.get('view') === 'student') return
      url.searchParams.set('view', 'calendar')
      history.replaceState(null, '', url)
      window.dispatchEvent(new Event('p10-calendar'))
    }
  })
  sw.register('/sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      registration = reg
      function observe() {
        const worker = reg.installing
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && reg.active) publish({ waiting: true })
          if (worker.state === 'redundant' && !reg.active) publish({ failed: true })
        })
      }
      publish({ waiting: !!reg.waiting, ready: !!reg.active })
      observe()
      reg.addEventListener('updatefound', observe)
      void sw.ready.then(() => publish({ ready: true, failed: false }))
      let last = Date.now()
      const refresh = () => {
        if (document.visibilityState === 'visible' && navigator.onLine && Date.now() - last > 3600000) {
          last = Date.now()
          void reg.update().catch(() => {})
        }
      }
      document.addEventListener('visibilitychange', refresh)
      window.addEventListener('online', refresh)
    })
    .catch(() => publish({ failed: true }))
}
