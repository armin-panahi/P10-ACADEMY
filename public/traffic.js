// No cookies, browser storage, referrer paths, search text, code or user identifiers.
function measure() {
  const queue = []
  let timer
  function flush() {
    clearTimeout(timer)
    if (!queue.length) return
    const body = JSON.stringify(queue.splice(0))
    if (!navigator.onLine) return
    fetch('/api/traffic', {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'origin',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body,
    }).catch(() => {})
  }
  function record(key) {
    if (!queue.length) timer = setTimeout(flush, 900)
    queue.push(key)
    if (queue.length === 8) flush()
  }
  const slug = /^[a-z0-9]+(-[a-z0-9]+)*$/
  const valid = (key) => typeof key === 'string' && key.length <= 64 && slug.test(key)
  const parts = location.pathname.split('/').filter(Boolean)
  if (!parts.length || parts[0] === 'index.html') record('home')
  else if (
    parts.length === 1 &&
    ['magazine', 'about', 'contact', 'terms', 'privacy'].includes(parts[0])
  )
    record(parts[0])
  else if (parts.length === 2 && valid(parts[1])) {
    const kind = { courses: 'course', paths: 'path', magazine: 'article' }[parts[0]]
    // Avoid tracking missing pages or arbitrary, potentially identifying URLs.
    if (kind && document.querySelector('[data-save="' + kind + ':' + parts[1] + '"]'))
      record(kind + ':' + parts[1])
  }
  window.addEventListener('p10-practice', () => record('practice'))
  window.addEventListener('p10-view-path', ({ detail }) => {
    if (valid(detail)) record('preview:' + detail)
  })
  window.addEventListener('p10-request', ({ detail }) => {
    if (['class', 'consult', 'course'].includes(detail)) record('request:' + detail)
  })
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush()
  })
}

if (
  navigator.doNotTrack !== '1' &&
  !navigator.globalPrivacyControl &&
  !new URLSearchParams(location.search).has('p10-check')
) {
  if (document.prerendering)
    document.addEventListener('prerenderingchange', measure, { once: true })
  else measure()
}
