// Never cache API responses or any student data. Only serve a static offline message.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate' || new URL(event.request.url).pathname !== '/') return
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          '<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>P10 Academy</title><body style="font:18px/2 Tahoma;text-align:center;padding:12vh 1rem;color:#172341;background:#fcfbf9"><h2>P10 Academy</h2><p>اتصال به سرور برقرار نشد.</p><a href="/">تلاش دوباره</a></body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
        ),
    ),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window' })
      .then((tabs) => (tabs.length ? tabs[0].focus() : self.clients.openWindow('/'))),
  )
})
