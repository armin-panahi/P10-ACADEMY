// The build supplies a closed list of public files and their content digests.
// Never add responses from live requests, including API traffic, to this cache.
const prefix = 'p10-academy-shell-'
const cacheName = prefix + '__REVISION__'
const files = __SHELL_FILES__

async function installFile(cache, [path, integrity]) {
  const request = new Request(new URL(path, self.location.origin), {
    cache: 'reload',
    credentials: 'omit',
    redirect: 'error',
    integrity,
  })
  for (let attempt = 0; ; attempt++) {
    try {
      return await cache.add(request)
    } catch (error) {
      // Cache.add reports fetch failures as TypeError. Never retry quota or storage errors.
      if (error.name !== 'TypeError' || attempt >= 2) throw error
      await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 500 : 1500))
    }
  }
}

async function installShell() {
  // Each revision has a separate cache. Only a fully installed worker can serve it.
  const existing = await caches.has(cacheName)
  const cache = await caches.open(cacheName)
  const entries = Object.entries(files)
  for (let i = 0; i < entries.length; i += 4) {
    // Bound concurrent downloads and wait for every write before cleaning up a failed install.
    const results = await Promise.allSettled(
      entries.slice(i, i + 4).map((file) => installFile(cache, file)),
    )
    const failed = results.find((result) => result.status === 'rejected')
    if (failed) {
      if (!existing) await caches.delete(cacheName)
      throw failed.reason
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(installShell())
})

// Keep the current version until the user accepts an update or closes all windows.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      const obsolete = keys.filter((name) => name.startsWith(prefix) && name !== cacheName)
      await Promise.all(obsolete.map((name) => caches.delete(name)))
      await self.clients.claim()
    })(),
  )
})

function documentPath(url) {
  if (url.pathname === '/panel.html') return '/panel.html'
  if (url.pathname === '/' || url.pathname === '/index.html') {
    return url.searchParams.has('view') ? '/panel.html' : '/'
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  // A shortcut's query is for the router only. Do not retain it in a cache key.
  const document = request.mode === 'navigate' ? documentPath(url) : undefined
  const key = document ?? url.pathname + url.search
  if (!Object.hasOwn(files, key)) return
  event.respondWith(
    caches
      .match(key, { cacheName, ignoreVary: true })
      .catch(() => undefined)
      .then((response) => response || fetch(request)),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window' })
      const app = tabs.find((tab) => {
        const url = new URL(tab.url)
        return documentPath(url) === '/panel.html' && url.searchParams.get('view') !== 'student'
      })
      if (!app) return self.clients.openWindow('/?view=calendar')
      await app.focus()
      app.postMessage({ type: 'OPEN_CALENDAR' })
    })(),
  )
})
