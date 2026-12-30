import { readSite } from '../server/site-store.mjs'
import { publicSite } from '../server/site-model.mjs'
import { renderPage, sitemap } from '../server/public-pages.mjs'

const matches =
  /^\/(?:(?:courses|paths|magazine)\/[a-z0-9-]{1,64}|magazine|about|contact|privacy|terms|sitemap\.xml)\/?$/

export function readerMiddleware(dev = false) {
  return (req, res, next) => {
    if (!matches.test(new URL(req.url, 'http://localhost').pathname)) return next()
    return serve(req, res, dev).catch(next)
  }
}

async function serve(req, res, dev) {
  const url = new URL(req.url, 'http://localhost')
  const path = (
    matches.test(url.pathname) ? url.pathname : '/' + (url.searchParams.get('path') || '')
  ).replace(/\/$/, '')
  if (!matches.test(path)) {
    res.statusCode = 404
    return res.end()
  }
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.statusCode = 405
    res.setHeader('Allow', 'GET, HEAD')
    return res.end()
  }
  res.setHeader('Cache-Control', 'no-cache')
  try {
    const site = publicSite((await readSite()).site)
    const xml = path === '/sitemap.xml'
    const page = xml ? { status: 200, html: sitemap(site) } : renderPage(path, site, dev)
    res.statusCode = page.status
    res.setHeader('Content-Type', (xml ? 'application/xml' : 'text/html') + '; charset=utf-8')
    res.end(req.method === 'HEAD' ? undefined : page.html)
  } catch {
    // A transient read failure must never deindex an existing page.
    res.statusCode = 503
    res.setHeader('Retry-After', '30')
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.end('دریافت محتوای آکادمی ممکن نشد. کمی بعد دوباره تلاش کنید.')
  }
}
export default (req, res) => serve(req, res, false)
