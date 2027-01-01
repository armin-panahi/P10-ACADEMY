import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  FileText,
  FolderOpen,
  GraduationCap,
  House,
  ImagePlus,
  Map,
  MessagesSquare,
  PanelBottom,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  Users,
} from 'lucide-react'
import { artNames, quizSlugs, siteProblem, validSite } from '../server/site-model.mjs'
import type { Site, SiteState, Art, Path, Course, BrandFooter } from './site-types'
import './site-manager.css'

type Props = { setWait?: (value: boolean) => void; onDirty?: (value: boolean) => void }
const sections = {
  home: ['صفحهٔ اصلی', House, 'عنوان، بنر، معرفی و تصویر'],
  courses: ['دوره‌ها', BookOpen, 'پیش‌نویس، به‌زودی و ثبت‌نام'],
  categories: ['دسته‌بندی‌ها', FolderOpen, 'گروه‌های فهرست دوره‌ها'],
  paths: ['مسیرهای یادگیری', Map, 'گام‌ها، مهارت‌ها و دوره‌ها'],
  articles: ['مقاله‌ها', FileText, 'مجلهٔ آموزشی'],
  teachers: ['مدرس‌ها', Users, 'پروفایل‌های عمومی'],
  reviews: ['دیدگاه‌ها', MessagesSquare, 'تأیید و انتشار با رضایت'],
  projects: ['پروژه‌ها', GraduationCap, 'نمونه‌کارهای دانش‌آموزان'],
  identity: ['هویت و تماس', Settings2, 'نام، لوگو، تماس و شبکهٔ اجتماعی'],
  footer: ['پاورقی سایت', PanelBottom, 'راه‌های تماس، خدمات و نمادهای اعتماد'],
  seo: ['سئو و قوانین', Search, 'عنوان، توضیحات و حریم خصوصی'],
} as const
type Section = keyof typeof sections
type List = Extract<Section, keyof Site>
type Edit = { section: Section; index: number; site: Site }
const isList = (key: Section): key is List => !['seo', 'home', 'identity', 'footer'].includes(key)
const perkLabels = ['پشتیبانی', 'ضمانت', 'گواهی', 'دسترسی']
const artLabel: Record<Art, string> = {
  python: 'پایتون',
  html: 'طراحی سایت',
  js: 'جاوااسکریپت',
  react: 'ری‌اکت',
  db: 'پایگاه داده',
  git: 'گیت',
  ai: 'هوش مصنوعی',
}
const statusLabel = { soon: 'به‌زودی', open: 'پذیرش درخواست', draft: 'پیش‌نویس' }
const fa = (n: number) => n.toLocaleString('fa-IR')

function create(site: Site, key: List) {
  const page = { title: '', slug: '', summary: '', seoTitle: '', seoDescription: '' }
  const unpublished = { title: '', summary: '', published: false }
  switch (key) {
    case 'categories':
      site.categories.push('')
      break
    case 'courses':
      site.courses.push({
        ...page,
        category: site.categories[0]!,
        image: '',
        art: 'python',
        level: '',
        prerequisites: '',
        syllabus: [],
        teacher: '',
        status: 'draft',
      })
      break
    case 'paths':
      site.paths.push({
        ...page,
        steps: [],
        skills: [],
        projects: [],
        courses: [],
        prerequisites: '',
        art: 'python',
        published: false,
      })
      break
    case 'articles':
      site.articles.push({
        ...page,
        image: '',
        category: '',
        body: '',
        published: false,
        date: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran' }).format(new Date()),
      })
      break
    case 'teachers':
      site.teachers.push({ ...unpublished, slug: '', image: '' })
      break
    case 'projects':
      site.projects.push({ ...unpublished, image: '', url: '' })
      break
    case 'reviews':
      site.reviews.push(unpublished)
      break
  }
}

// Keep references coherent on rename or deletion. Unpublishing preserves private links.
function prepare({ section, index, site }: Edit, old: Site, remove = false) {
  const next = structuredClone(site)
  if (section === 'categories') {
    const name = next.categories[index]!.trim()
    next.categories[index] = name
    for (const c of next.courses) if (c.category === old.categories[index] && !remove) c.category = name
  }
  if (section === 'teachers') {
    const from = old.teachers[index]?.slug
    for (const c of next.courses)
      if (c.teacher === from) c.teacher = remove ? '' : next.teachers[index]!.slug
  }
  if (section === 'courses') {
    const from = old.courses[index]?.slug
    for (const p of next.paths)
      p.courses = p.courses.flatMap((id) =>
        id !== from ? [id] : remove ? [] : [next.courses[index]!.slug],
      )
    const c = next.courses[index]!
    c.syllabus = c.syllabus.map((s) => s.trim()).filter(Boolean)
  }
  if (section === 'paths') {
    const p = next.paths[index]!
    p.skills = p.skills.map((s) => s.trim()).filter(Boolean)
    p.projects = p.projects.map((s) => s.trim()).filter(Boolean)
  }
  if (remove && isList(section)) next[section].splice(index, 1)
  return next
}

async function makeImage(file: File, max: number) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw new Error('عکس PNG، JPG یا WebP تا ۱۰ مگابایت انتخاب کنید.')
  const source = await createImageBitmap(file).catch(() => null)
  if (!source) throw new Error('مرورگر تصویر را نخواند. یک فایل دیگر انتخاب کنید.')
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('امکان آماده‌سازی تصویر وجود ندارد.')
    for (let size = max; size >= 240; size *= 0.76) {
      const scale = Math.min(1, size / Math.max(source.width, source.height))
      canvas.width = Math.max(1, Math.round(source.width * scale))
      canvas.height = Math.max(1, Math.round(source.height * scale))
      context.drawImage(source, 0, 0, canvas.width, canvas.height)
      const result = canvas.toDataURL('image/webp', 0.84)
      if (result.length < 350000 && /^data:image\/(webp|png);base64,/.test(result)) return result
    }
    throw new Error('حجم تصویر زیاد است. یک عکس ساده‌تر انتخاب کنید.')
  } finally {
    source.close()
  }
}

function ImageField({
  name,
  value,
  size = 1040,
  onChange,
  wait,
  warn,
}: {
  name: string
  value: string
  size?: number
  onChange: (s: string) => void
  wait: (v: boolean) => void
  warn: (s: string) => void
}) {
  return (
    <div className="site-image">
      <label>
        <span>
          <ImagePlus />
          {name}
        </span>
        <input
          type="file"
          accept="image/png,image/webp,image/jpeg"
          onChange={async (event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            wait(true)
            warn('')
            try {
              onChange(await makeImage(file, size))
            } catch (err) {
              warn(err instanceof Error ? err.message : 'تصویر بارگذاری نشد.')
            } finally {
              wait(false)
            }
          }}
        />
      </label>
      {value && (
        <div className="site-row">
          <img src={value} alt={name} />
          <button type="button" className="link" onClick={() => onChange('')}>
            حذف تصویر
          </button>
        </div>
      )}
    </div>
  )
}

type FieldOptions = {
  required?: boolean
  lines?: number
  type?: 'date' | 'url' | 'email' | 'tel'
  ltr?: boolean
  hint?: string
  readOnly?: boolean
}
function field(
  name: string,
  value: string,
  set: (v: string) => void,
  limit: number,
  options: FieldOptions = {},
) {
  const { required, lines, type, ltr, hint, readOnly } = options
  const common = {
    value,
    readOnly,
    required,
    maxLength: limit,
    dir: ltr ? 'ltr' : undefined,
    'aria-label': name,
  }
  return (
    <label>
      {name}
      {lines ? (
        <textarea {...common} rows={lines} onChange={(e) => set(e.currentTarget.value)} />
      ) : (
        <input {...common} type={type || 'text'} onChange={(e) => set(e.currentTarget.value)} />
      )}
      {hint && <small>{hint}</small>}
    </label>
  )
}

function lines(name: string, values: string[], onChange: (v: string[]) => void, limit: number) {
  return field(name, values.join('\n'), (s) => onChange(s.split('\n')), limit, {
    lines: 3,
    hint: 'هر مورد را در یک خط بنویسید.',
  })
}
function InputFields({
  edit,
  update,
  wait,
  warn,
}: {
  edit: Edit
  update: (site: Site) => void
  wait: (v: boolean) => void
  warn: (s: string) => void
}) {
  const { site, section, index } = edit
  const brand = site.brand
  function setBrand(key: Exclude<keyof Site['brand'], 'footer'>) {
    return (value: string) => update({ ...site, brand: { ...brand, [key]: value } })
  }
  function patch<T extends Exclude<List, 'categories'>>(key: T) {
    return (item: Partial<Site[T][number]>) => {
      const list = site[key].slice()
      list[index] = { ...list[index]!, ...item }
      update({ ...site, [key]: list })
    }
  }
  function image(name: string, value: string, onChange: (v: string) => void, size?: number) {
    return (
      <ImageField name={name} value={value} onChange={onChange} warn={warn} wait={wait} size={size} />
    )
  }
  function slug(value: string, set: (v: string) => void, locked = false) {
    return field('نشانی کوتاه', value, set, 64, {
      required: true,
      ltr: true,
      readOnly: locked,
      hint: locked
        ? 'برای ارتباط با پرسش‌نامه، این نشانی ثابت است.'
        : 'با حروف کوچک انگلیسی، عدد و خط تیره بنویسید. تغییر نشانی، لینک قدیمی را از دسترس خارج می‌کند.',
    })
  }
  function seo(
    row: { seoTitle: string; seoDescription: string },
    set: (change: { seoTitle?: string; seoDescription?: string }) => void,
  ) {
    return (
      <details>
        <summary>نمایش در موتورهای جست‌وجو</summary>
        {field('عنوان سئو', row.seoTitle, (s) => set({ seoTitle: s }), 120)}
        {field('توضیحات سئو', row.seoDescription, (s) => set({ seoDescription: s }), 320, { lines: 3 })}
      </details>
    )
  }
  function art(v: Art, set: (v: Art) => void) {
    return (
      <label>
        طرح پیش‌فرض
        <select value={v} onChange={(e) => set(e.target.value as Art)}>
          {artNames.map((a) => (
            <option key={a} value={a}>
              {artLabel[a]}
            </option>
          ))}
        </select>
      </label>
    )
  }
  function publish(value: boolean, onChange: (value: boolean) => void, consent = false) {
    return (
      <label className="check">
        <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
        {consent ? 'رضایت انتشار گرفته‌ام و نمایش عمومی را تأیید می‌کنم.' : 'انتشار در سایت'}
      </label>
    )
  }
  switch (section) {
    case 'home':
      return (
        <>
          {field('عنوان صفحهٔ اصلی', brand.heading, setBrand('heading'), 120, { required: true })}
          {field('توضیح کوتاه', brand.description, setBrand('description'), 500, {
            required: true,
            lines: 3,
          })}
          {field('متن بنر', brand.banner, setBrand('banner'), 240, {
            hint: 'برای برداشتن بنر، متن را پاک کنید.',
          })}
          {image('تصویر اصلی', brand.hero, setBrand('hero'), 1400)}
          {field('دربارهٔ آکادمی', brand.about, setBrand('about'), 6000, { lines: 5 })}
        </>
      )
    case 'identity':
      return (
        <>
          {field('نام آکادمی', brand.name, setBrand('name'), 80, { required: true })}
          {image('لوگو', brand.logo, setBrand('logo'), 600)}
          {field('راه‌های ارتباطی', brand.contact, setBrand('contact'), 2000, { lines: 3 })}
          {field('شمارهٔ تماس', brand.phone, setBrand('phone'), 32, { type: 'tel', ltr: true })}
          {field('ایمیل', brand.email, setBrand('email'), 200, { type: 'email', ltr: true })}
          {field('لینک شبکهٔ اجتماعی', brand.social, setBrand('social'), 500, {
            type: 'url',
            ltr: true,
            hint: 'لینک باید با https:// شروع شود.',
          })}
        </>
      )
    case 'footer': {
      const footer: BrandFooter = brand.footer ?? {
        address: '',
        hours: '',
        phone2: '',
        telegram: '',
        instagram: '',
        whatsapp: '',
        perks: perkLabels.map(() => ({ title: '', subtitle: '' })),
        badges: [],
      }
      const set = (changes: Partial<BrandFooter>) =>
        update({ ...site, brand: { ...brand, footer: { ...footer, ...changes } } })
      return (
        <>
          <small>این اطلاعات عمومی است. ایمیل و شمارهٔ اصلی با بخش «هویت و تماس» مشترک‌اند.</small>
          <div className="site-pair">
            {field('شمارهٔ تماس', brand.phone, setBrand('phone'), 32, { type: 'tel', ltr: true })}
            {field('شمارهٔ تماس دوم', footer.phone2, (phone2) => set({ phone2 }), 32, {
              type: 'tel',
              ltr: true,
            })}
          </div>
          <div className="site-pair">
            {field('ایمیل', brand.email, setBrand('email'), 200, { type: 'email', ltr: true })}
            {field('ساعت پاسخ‌گویی', footer.hours, (hours) => set({ hours }), 100)}
          </div>
          {field('نشانی آکادمی', footer.address, (address) => set({ address }), 240)}
          <details>
            <summary>شبکه‌های اجتماعی</summary>
            <small>لینک کامل صفحهٔ رسمی آکادمی را با https وارد کنید.</small>
            {(
              [
                ['telegram', 'تلگرام'],
                ['instagram', 'اینستاگرام'],
                ['whatsapp', 'واتس‌اپ'],
              ] as const
            ).map(([key, name]) => (
              <div key={key}>
                {field('لینک ' + name, footer[key], (value) => set({ [key]: value }), 500, {
                  type: 'url',
                  ltr: true,
                })}
              </div>
            ))}
          </details>
          <details>
            <summary>خدمات آکادمی</summary>
            <small>
              فقط خدمات و تعهدات واقعی را بنویسید. هر کادر خالی با متن پیش‌فرض نمایش داده می‌شود.
            </small>
            {footer.perks.map((perk, i) => {
              const change = (values: Partial<typeof perk>) =>
                set({ perks: footer.perks.map((p, j) => (i === j ? { ...p, ...values } : p)) })
              return (
                <div className="site-pair" key={i}>
                  {field('عنوان ' + perkLabels[i], perk.title, (title) => change({ title }), 48)}
                  {field(
                    'توضیح ' + perkLabels[i],
                    perk.subtitle,
                    (subtitle) => change({ subtitle }),
                    80,
                  )}
                </div>
              )
            })}
          </details>
          <details>
            <summary>نمادهای اعتماد ({fa(footer.badges.length)} از ۵)</summary>
            <small>
              فقط نماد معتبر خود آکادمی را به همراه لینک استعلام آن در سایت صادرکننده قرار دهید.
            </small>
            {footer.badges.map((badge, i) => {
              const change = (values: Partial<typeof badge>) =>
                set({ badges: footer.badges.map((b, j) => (i === j ? { ...b, ...values } : b)) })
              const label = 'نماد ' + fa(i + 1)
              return (
                <div className="site-step" key={i}>
                  <div className="site-row">
                    <b>{label}</b>
                    <button
                      type="button"
                      className="link danger"
                      onClick={() => set({ badges: footer.badges.filter((_, j) => j !== i) })}
                    >
                      حذف {label}
                    </button>
                  </div>
                  {field('نام ' + label, badge.title, (title) => change({ title }), 48, {
                    required: true,
                  })}
                  {field('لینک استعلام ' + label, badge.url, (url) => change({ url }), 500, {
                    type: 'url',
                    required: true,
                    ltr: true,
                  })}
                  {image('تصویر ' + label, badge.image, (image) => change({ image }), 320)}
                </div>
              )
            })}
            {footer.badges.length < 5 && (
              <button
                type="button"
                className="secondary"
                onClick={() => set({ badges: [...footer.badges, { title: '', image: '', url: '' }] })}
              >
                <Plus />
                افزودن نماد
              </button>
            )}
          </details>
        </>
      )
    }
    case 'seo':
      return (
        <>
          {field('عنوان سئوی صفحهٔ اصلی', brand.seoTitle, setBrand('seoTitle'), 120)}
          {field('توضیحات سئوی صفحهٔ اصلی', brand.seoDescription, setBrand('seoDescription'), 320, {
            lines: 3,
          })}
          {field('حریم خصوصی', brand.privacy, setBrand('privacy'), 12000, { lines: 5 })}
          {field('قوانین استفاده', brand.terms, setBrand('terms'), 12000, { lines: 5 })}
        </>
      )
    case 'categories':
      return field(
        'نام دسته',
        site.categories[index]!,
        (value) => {
          const categories = site.categories.slice()
          categories[index] = value
          update({ ...site, categories })
        },
        48,
        { required: true, hint: 'با تغییر نام، دستهٔ تمام دوره‌های مرتبط هم تغییر می‌کند.' },
      )
    case 'courses': {
      const c = site.courses[index]!
      const set = patch('courses')
      return (
        <>
          {field('نام دوره', c.title, (s) => set({ title: s }), 80, { required: true })}
          {slug(c.slug, (s) => set({ slug: s }))}
          <div className="site-pair">
            <label>
              دستهٔ دوره
              <select value={c.category} onChange={(e) => set({ category: e.target.value })}>
                {site.categories.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              وضعیت دوره
              <select
                value={c.status}
                onChange={(e) => set({ status: e.target.value as Course['status'] })}
              >
                {Object.entries(statusLabel).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <small>
            این فهرست برای معرفی عمومی است. دسترسی به ویدئوهای خصوصی از قسمت دوره‌های پنل مدیریت می‌شود.
          </small>
          {field('معرفی دوره', c.summary, (s) => set({ summary: s }), 2400, { lines: 4 })}
          {image('تصویر دوره', c.image, (s) => set({ image: s }))}
          <div className="site-pair">
            {art(c.art, (value) => set({ art: value }))}
            <label>
              مدرس
              <select value={c.teacher} onChange={(e) => set({ teacher: e.target.value })}>
                <option value="">هنوز تعیین نشده</option>
                {site.teachers.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.title}
                    {t.published ? '' : ' (پیش‌نویس)'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {field('سطح دوره', c.level, (s) => set({ level: s }), 90)}
          {field('پیش‌نیازها', c.prerequisites, (s) => set({ prerequisites: s }), 800, { lines: 2 })}
          {lines('سرفصل‌ها', c.syllabus, (syllabus) => set({ syllabus }), 30000)}
          {seo(c, set)}
        </>
      )
    }
    case 'paths': {
      const p = site.paths[index]!
      const set = patch('paths')
      function changeStep(i: number, j: 0 | 1, text: string) {
        const steps: Path['steps'] = p.steps.map(([a, b]) => [a, b])
        steps[i]![j] = text
        set({ steps })
      }
      return (
        <>
          {field('نام مسیر', p.title, (s) => set({ title: s }), 64, { required: true })}
          {slug(p.slug, (s) => set({ slug: s }), index < quizSlugs.length)}
          {field('معرفی مسیر', p.summary, (s) => set({ summary: s }), 1400, {
            lines: 3,
            required: p.published,
          })}
          {art(p.art, (a) => set({ art: a }))}
          {field('پیش‌نیازها', p.prerequisites, (s) => set({ prerequisites: s }), 800, { lines: 2 })}
          {lines('مهارت‌ها و فناوری‌ها', p.skills, (skills) => set({ skills }), 4000)}
          {lines('پروژه‌های پیشنهادی', p.projects, (projects) => set({ projects }), 7200)}
          <strong>نقشهٔ راه</strong>
          {p.steps.map(([title, text], i) => (
            <div className="site-step" key={i}>
              <div className="site-row">
                <b>گام {fa(i + 1)}</b>
                {i > 0 && (
                  <button
                    className="link"
                    type="button"
                    onClick={() => {
                      const steps = p.steps.slice()
                      steps.splice(i - 1, 0, ...steps.splice(i, 1))
                      set({ steps })
                    }}
                  >
                    انتقال به بالا
                  </button>
                )}
                <button
                  className="link danger"
                  type="button"
                  onClick={() => set({ steps: p.steps.filter((_, k) => k !== i) })}
                >
                  حذف گام
                </button>
              </div>
              {field('عنوان گام ' + fa(i + 1), title, (s) => changeStep(i, 0, s), 120, {
                required: true,
              })}
              {field('شرح گام ' + fa(i + 1), text, (s) => changeStep(i, 1, s), 800, {
                required: true,
                lines: 2,
              })}
            </div>
          ))}
          {p.steps.length < 40 && (
            <button
              type="button"
              className="secondary"
              onClick={() => set({ steps: [...p.steps, ['', '']] })}
            >
              <Plus />
              افزودن گام
            </button>
          )}
          <details>
            <summary>دوره‌های مرتبط ({fa(p.courses.length)})</summary>
            {site.courses.map((course) => (
              <label key={course.slug} className="check">
                <input
                  type="checkbox"
                  checked={p.courses.includes(course.slug)}
                  onChange={(e) =>
                    set({
                      courses: e.target.checked
                        ? [...p.courses, course.slug]
                        : p.courses.filter((x) => x !== course.slug),
                    })
                  }
                />
                {course.title}
                {course.status === 'draft' ? ' (پیش‌نویس)' : ''}
              </label>
            ))}
          </details>
          {seo(p, set)}
          {publish(p.published, (published) => set({ published }))}
        </>
      )
    }
    case 'articles': {
      const article = site.articles[index]!
      const set = patch('articles')
      return (
        <>
          {field('عنوان مقاله', article.title, (s) => set({ title: s }), 140, { required: true })}
          {slug(article.slug, (s) => set({ slug: s }))}
          <div className="site-pair">
            {field('دستهٔ مقاله', article.category, (s) => set({ category: s }), 48, { required: true })}
            {field('تاریخ مقاله', article.date, (s) => set({ date: s }), 10, {
              required: true,
              type: 'date',
              ltr: true,
            })}
          </div>
          {image('تصویر مقاله', article.image, (s) => set({ image: s }))}
          {field('خلاصهٔ مقاله', article.summary, (s) => set({ summary: s }), 1000, {
            lines: 3,
            required: article.published,
          })}
          {field('متن مقاله', article.body, (s) => set({ body: s }), 60000, {
            lines: 12,
            required: article.published,
            hint: 'تیتر را با ## و یک فاصله شروع کنید. قبل و بعد از نمونه‌کد، در یک خط جداگانه سه علامت ``` بگذارید.',
          })}
          {seo(article, set)}
          {publish(article.published, (published) => set({ published }))}
        </>
      )
    }
    case 'teachers': {
      const t = site.teachers[index]!
      const set = patch('teachers')
      return (
        <>
          {field('نام مدرس', t.title, (s) => set({ title: s }), 120, { required: true })}
          {slug(t.slug, (s) => set({ slug: s }))}
          {field('معرفی مدرس', t.summary, (s) => set({ summary: s }), 1400, {
            lines: 4,
            required: true,
          })}
          {image('تصویر مدرس', t.image, (s) => set({ image: s }), 600)}
          {publish(t.published, (published) => set({ published }))}
        </>
      )
    }
    case 'reviews': {
      const r = site.reviews[index]!
      const set = patch('reviews')
      return (
        <>
          {field('نام نمایشی', r.title, (s) => set({ title: s }), 120, { required: true })}
          {field('متن دیدگاه', r.summary, (s) => set({ summary: s }), 1400, {
            lines: 5,
            required: true,
          })}
          {publish(r.published, (published) => set({ published }), true)}
        </>
      )
    }
    case 'projects': {
      const p = site.projects[index]!
      const set = patch('projects')
      return (
        <>
          {field('نام پروژه', p.title, (s) => set({ title: s }), 120, { required: true })}
          {field('معرفی پروژه', p.summary, (s) => set({ summary: s }), 1400, {
            lines: 5,
            required: true,
          })}
          {image('تصویر پروژه', p.image, (s) => set({ image: s }))}
          {field('لینک پروژه', p.url, (s) => set({ url: s }), 500, {
            ltr: true,
            type: 'url',
            hint: 'لینک باید با https:// شروع شود.',
          })}
          {publish(p.published, (published) => set({ published }), true)}
        </>
      )
    }
  }
}

function labelFor(row: Site[List][number]) {
  if (typeof row === 'string') return row
  if ('status' in row) return statusLabel[row.status]
  return row.published ? 'منتشرشده' : 'پیش‌نویس'
}
function subject(row: Site[List][number]) {
  return typeof row === 'string' ? row : row.title
}

const loadError = (status: number) =>
  status === 401 || status === 403
    ? 'برای مدیریت وب‌سایت دوباره وارد پنل مدرس شوید.'
    : status === 413
      ? 'حجم مطالب از حد مجاز بیشتر است. تصاویر کوچک‌تر انتخاب کنید.'
      : 'ارتباط با سرور برقرار نشد. اینترنت را بررسی کنید.'

export function SiteManager({ setWait, onDirty }: Props = {}) {
  const [state, setState] = useState<SiteState>()
  const [section, openSection] = useState<List>()
  const [edit, setEdit] = useState<Edit>()
  const [message, warn] = useState('')
  const [notice, success] = useState('')
  const [pending, wait] = useState(false)
  const [dirty, mark] = useState(false)
  const [deleting, confirmDelete] = useState(false)
  const [conflict, changed] = useState(false)
  const [refresh, reload] = useState(0)
  const [filter, search] = useState('')
  const wrapper = useRef<HTMLDivElement>(null)
  const row = edit?.index
  const key = edit?.section
  useEffect(() => {
    onDirty?.(dirty)
    if (!dirty) return
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [onDirty, dirty])
  useEffect(() => {
    wrapper.current?.closest('dialog')?.scrollTo(0, 0)
  }, [section, key, row])
  useEffect(() => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 20000)
    let active = true
    async function load() {
      try {
        const res = await fetch('/api/site?manage=1', {
          cache: 'no-store',
          signal: controller.signal,
          redirect: 'error',
        })
        if (!res.ok) throw res.status
        const result = (await res.json()) as SiteState
        if (!result.revision || !validSite(result.site)) throw 503
        if (active) setState(result)
      } catch (e) {
        if (active) warn(loadError(Number(e)))
      } finally {
        clearTimeout(timeout)
      }
    }
    void load()
    return () => {
      active = false
      controller.abort()
      clearTimeout(timeout)
    }
  }, [refresh])
  function setBusy(v: boolean) {
    wait(v)
    setWait?.(v)
  }
  function reset() {
    setEdit(undefined)
    mark(false)
    confirmDelete(false)
    warn('')
    success('')
    changed(false)
  }
  function discard() {
    if (dirty && !window.confirm('ویرایش‌های ذخیره‌نشده کنار گذاشته شوند؟')) return false
    reset()
    return true
  }
  function retry() {
    if (!discard()) return
    setState(undefined)
    reload((v) => v + 1)
  }
  function start(part: Section, position = -1) {
    if (!state) return
    reset()
    const draft = structuredClone(state.site)
    if (isList(part) && position === draft[part].length) create(draft, part)
    setEdit({ site: draft, section: part, index: position })
  }
  const error = message && (
    <div className="site-error" role="alert">
      <p>{message}</p>
      {(conflict || !state) && (
        <button type="button" className="link" onClick={retry}>
          دریافت نسخهٔ تازه
        </button>
      )}
    </div>
  )
  if (!state)
    return <div className="site-manager">{error || <p role="status">در حال دریافت محتوای سایت…</p>}</div>
  const { site } = state
  const existing = edit && isList(edit.section) && edit.index < site[edit.section].length
  const locked = key === 'paths' && row! < quizSlugs.length
  async function save(remove = false) {
    if (!state || !edit || pending) return
    const data = prepare(edit, state.site, remove)
    const issue = siteProblem(data)
    if (issue) {
      warn(issue)
      return
    }
    const payload = JSON.stringify({ site: data, revision: state.revision })
    if (new Blob([payload]).size > 3500000) {
      warn(loadError(413))
      return
    }
    setBusy(true)
    warn('')
    try {
      const res = await fetch('/api/site', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(26000),
        body: payload,
      })
      if (res.status === 409) {
        changed(true)
        warn(
          'محتوا در دستگاه دیگری تغییر کرده است. ویرایش شما هنوز اینجاست. پیش از دریافت نسخهٔ تازه، متن مورد نیاز را کپی کنید.',
        )
        return
      }
      if (!res.ok) throw res.status
      const next = (await res.json()) as SiteState
      if (!validSite(next.site) || !next.revision) throw 503
      setState(next)
      reset()
      search('')
      success(remove ? 'حذف شد.' : 'تغییرات ذخیره شد.')
    } catch (e) {
      warn(loadError(Number(e)))
    } finally {
      setBusy(false)
    }
  }
  const rows = section
    ? site[section]
        .map((item, i) => ({ item, i }))
        .filter(({ item }) => subject(item).toLowerCase().includes(filter.trim().toLowerCase()))
    : []
  return (
    <div className="site-manager" ref={wrapper}>
      {notice && (
        <p role="status" className="site-saved">
          <Check />
          {notice}
        </p>
      )}
      {edit ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!deleting) void save()
          }}
        >
          <fieldset disabled={pending}>
            <div className="site-row">
              <h3>{sections[edit.section][0]}</h3>
              <button className="link" type="button" onClick={discard}>
                انصراف
              </button>
            </div>
            {!deleting && (
              <InputFields
                edit={edit}
                update={(site) => {
                  setEdit({ ...edit, site })
                  mark(true)
                  if (!conflict) warn('')
                }}
                warn={warn}
                wait={setBusy}
              />
            )}
            {error}
            {deleting ? (
              <div className="site-delete">
                <p>
                  «{isList(edit.section) && subject(site[edit.section][edit.index]!)}» از وب‌سایت و فهرست
                  مدیریت حذف شود؟ این کار برگشت‌پذیر نیست.
                </p>
                {key === 'teachers' && <small>نام این مدرس از دوره‌ها برداشته می‌شود.</small>}
                {key === 'courses' && (
                  <small>
                    این دوره از مسیرهای مرتبط هم برداشته می‌شود. ویدئوهای خصوصی تغییری نمی‌کنند.
                  </small>
                )}
                <div className="site-row">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      confirmDelete(false)
                      if (!conflict) warn('')
                    }}
                  >
                    نگه داشتن
                  </button>
                  <button type="button" className="primary destructive" onClick={() => save(true)}>
                    تأیید حذف
                  </button>
                </div>
              </div>
            ) : (
              <div className="site-row site-actions">
                <button type="submit" className="primary" disabled={conflict}>
                  {pending ? 'لطفاً صبر کنید…' : 'ذخیره تغییرات'}
                </button>
                {existing && !locked && (
                  <button
                    type="button"
                    className="link danger"
                    onClick={() => {
                      if (
                        edit.section === 'categories' &&
                        site.courses.some((c) => c.category === site.categories[edit.index])
                      )
                        return warn('ابتدا دوره‌های این دسته را به دستهٔ دیگری منتقل کنید.')
                      if (edit.section === 'categories' && site.categories.length === 1)
                        return warn('حداقل یک دسته برای دوره‌ها لازم است.')
                      warn('')
                      confirmDelete(true)
                    }}
                  >
                    <Trash2 />
                    حذف
                  </button>
                )}
              </div>
            )}
          </fieldset>
        </form>
      ) : section ? (
        <div className="site-list">
          <div className="site-row">
            <button
              type="button"
              className="link"
              onClick={() => {
                openSection(undefined)
                success('')
                search('')
              }}
            >
              <ArrowRight />
              همهٔ بخش‌ها
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => start(section, site[section].length)}
            >
              <Plus />
              افزودن
            </button>
          </div>
          <h3>
            {sections[section][0]} ({fa(site[section].length)})
          </h3>
          {site[section].length > 5 && (
            <input
              type="search"
              aria-label="جست‌وجو در فهرست"
              value={filter}
              onChange={(e) => search(e.target.value)}
              placeholder="جست‌وجو در فهرست…"
            />
          )}
          {(section === 'reviews' || section === 'projects') && (
            <small>
              فقط با اجازهٔ صاحب اثر یا ولی دانش‌آموز منتشر کنید. شماره تماس و اطلاعات خصوصی را ننویسید.
            </small>
          )}
          {!rows.length && <p>{filter ? 'نتیجه‌ای پیدا نشد.' : 'هنوز موردی ثبت نشده است.'}</p>}
          {rows.map(({ item, i }) => (
            <button type="button" key={i} onClick={() => start(section, i)} className="site-entry">
              <span>
                <b>{subject(item)}</b>
                {typeof item !== 'string' && <small>{labelFor(item)}</small>}
              </span>
              <Pencil />
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="site-row">
            <small>اطلاعات عمومی آکادمی</small>
            <a className="link" href="/" target="_blank" rel="noopener noreferrer">
              مشاهدهٔ سایت
            </a>
          </div>
          <div className="site-sections">
            {(Object.keys(sections) as Section[]).map((part) => {
              const [label, Icon, hint] = sections[part]
              return (
                <button
                  type="button"
                  className="site-entry"
                  key={part}
                  aria-label={label}
                  onClick={() => {
                    success('')
                    if (isList(part)) openSection(part)
                    else start(part)
                  }}
                >
                  <Icon />
                  <span>
                    <b>{label}</b>
                    <small>{hint}</small>
                  </span>
                  <ChevronLeft />
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
