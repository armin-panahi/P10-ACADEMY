import { icon } from './navigation.js'

const academyURL = 'https://p10academy.ir/'
const fa = (text) => text.replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[digit])
const dial = (phone) =>
  phone.replace(/[۰-۹٠-٩]/g, (digit) => String(digit.charCodeAt(0) & 15)).replace(/[^+0-9]/g, '')

function anchor(href, text) {
  const a = document.createElement('a')
  a.href = href
  a.textContent = text
  if (href.startsWith('https://')) {
    a.rel = 'noopener noreferrer'
    a.target = '_blank'
  }
  return a
}

function contact(address, { email, phone, footer = {} }) {
  function row(symbol, label, ...parts) {
    const line = document.createElement('span')
    const heading = document.createElement('span')
    heading.className = 'sr'
    heading.textContent = label + ' '
    line.append(icon(symbol), heading, ...parts)
    address.append(line)
  }
  address.replaceChildren()
  if (email) row('Mail', 'ایمیل', anchor('mailto:' + email, email))
  const numbers = [phone, footer.phone2].filter(Boolean)
  if (numbers.length) {
    const links = numbers.flatMap((number, i) => {
      const a = anchor('tel:' + dial(number), fa(number))
      a.dir = 'ltr'
      return i ? [' / ', a] : [a]
    })
    row('Phone', 'شمارهٔ تماس', ...links)
  }
  if (footer.address) row('MapPin', 'نشانی', footer.address)
  if (footer.hours) row('Clock', 'پاسخ‌گویی', fa(footer.hours))
}

function socialLinks(container, { social, footer = {} }) {
  const url = encodeURIComponent(academyURL)
  const accounts = [
    ['Send', 'تلگرام', footer.telegram, 'https://t.me/share/url?url=' + url],
    ['Instagram', 'اینستاگرام', footer.instagram],
    ['Whatsapp', 'واتس‌اپ', footer.whatsapp, 'https://wa.me/?text=' + url],
  ]
  if (social && !accounts.some(([, , account]) => account === social))
    accounts.push(['Globe', 'شبکهٔ اجتماعی', social])
  const result = []
  for (const [symbol, label, account, share] of accounts) {
    if (account || share) {
      const a = anchor(account || share, '')
      const name = account ? 'صفحهٔ آکادمی در ' + label : 'اشتراک‌گذاری در ' + label
      a.title = name
      a.setAttribute('aria-label', name)
      a.append(icon(symbol))
      result.push(a)
    } else {
      const copy = document.createElement('button')
      const message = document.createElement('span')
      copy.type = 'button'
      copy.title = 'کپی لینک آکادمی'
      copy.setAttribute('aria-label', copy.title)
      message.setAttribute('role', 'status')
      copy.append(icon('Link2'), message)
      let timeout
      copy.onclick = async () => {
        clearTimeout(timeout)
        try {
          await navigator.clipboard.writeText(academyURL)
          message.textContent = 'لینک کپی شد'
        } catch {
          message.textContent = academyURL
        }
        timeout = setTimeout(() => {
          message.textContent = ''
        }, 3200)
      }
      result.push(copy)
    }
  }
  container.replaceChildren(...result)
}

// Public lookup and academy policies are resources, never proof of a certification.
const resources = [
  { title: 'استعلام اینماد', symbol: 'TrustLookup', url: 'https://enamad.ir/DomainListForMIMT' },
  { title: 'حریم خصوصی', symbol: 'LockKeyhole', url: '/privacy' },
  { title: 'قوانین و مقررات', symbol: 'FileCheck2', url: '/terms' },
  { title: 'بررسی اتصال', symbol: 'Wifi', url: '/connect.html' },
  { title: 'معرفی آکادمی', symbol: 'BadgeInfo', url: '/about' },
]

function trust(section, badges = []) {
  const slides = badges.length ? badges : resources
  const display = section.querySelector('.trust-slide')
  const controls = section.querySelector('.trust-controls')
  const dots = section.querySelector('.trust-dots')
  section.querySelector('h2').textContent = badges.length ? 'نمادهای اعتماد' : 'اعتماد و استعلام'
  controls.hidden = slides.length < 2
  let current = 0
  function choose(index) {
    current = (index + slides.length) % slides.length
    const item = slides[current]
    const a = anchor(item.url, item.title)
    if (item.image) {
      const image = new Image(72, 72)
      image.alt = ''
      image.src = item.image
      image.loading = 'lazy'
      a.prepend(image)
      a.title = 'استعلام ' + item.title
    } else {
      const mark = document.createElement('span')
      mark.className = 'trust-symbol'
      mark.append(icon(item.symbol))
      a.prepend(mark)
      if (item === resources[0]) a.title = 'جست‌وجوی p10academy.ir در فهرست دارندگان اینماد'
      if (item.url === '/connect.html') a.rel = 'nofollow'
    }
    display.replaceChildren(a)
    Array.from(dots.children).forEach((dot, i) =>
      dot.setAttribute('aria-pressed', String(i === current)),
    )
  }
  dots.replaceChildren(
    ...slides.map(({ title }, index) => {
      const dot = document.createElement('button')
      dot.type = 'button'
      dot.setAttribute('aria-label', title)
      dot.onclick = () => choose(index)
      return dot
    }),
  )
  controls.firstElementChild.onclick = () => choose(current - 1)
  controls.lastElementChild.onclick = () => choose(current + 1)
  section.onkeydown = (e) => {
    if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return
    e.preventDefault()
    choose(current + (e.key === 'ArrowLeft' ? 1 : -1))
    if (dots.contains(e.target)) dots.children[current].focus()
    else if (e.target.tagName === 'A') display.firstElementChild.focus()
  }
  choose(0)
}

export function academyFooter(root) {
  const features = Array.from(root.querySelectorAll('.foot-features a'), (el) => ({
    el,
    title: el.querySelector('strong').textContent,
    subtitle: el.querySelector('span').textContent,
  }))
  const strip = root.querySelector('.foot-strip')
  if ('IntersectionObserver' in window) {
    // Keep the floating help and scroll controls clear of the social and credit links.
    const observer = new IntersectionObserver(
      ([entry]) => {
        document.body.classList.toggle('at-foot-strip', entry.isIntersecting)
      },
      { rootMargin: '0px 0px 60px' },
    )
    observer.observe(strip)
  }
  return (brand = {}) => {
    if (brand.name) {
      root.querySelector('.foot-rights').textContent = 'تمامی حقوق برای ' + brand.name + ' محفوظ است.'
      root.querySelector('.foot-credit b').textContent = brand.name
      contact(root.querySelector('address'), brand)
    }
    if (brand.about !== undefined) root.querySelector('.foot-about p').textContent = brand.about
    features.forEach(({ el, title, subtitle }, i) => {
      const item = brand.footer?.perks?.[i]
      el.querySelector('strong').textContent = item?.title || title
      el.querySelector('span').textContent = item?.subtitle || subtitle
    })
    socialLinks(root.querySelector('.foot-social'), brand)
    trust(root.querySelector('.foot-trust'), brand.footer?.badges)
  }
}
