// Public site records and the teacher's private panel have independent lifecycles.
// These initial maps mirror the offline quiz. Their slugs stay stable for saved links.
export const quizSlugs = ['python', 'web', 'frontend', 'backend', 'ai', 'tools']
export const artNames = ['python', 'html', 'js', 'react', 'db', 'git', 'ai']
const pathDefaults = [
  {
    title: 'شروع برنامه‌نویسی',
    summary: 'با پایتون از اولین ورودی تا ساخت یک بازی کوچک پیش برو.',
    steps: [
      ['ورودی و خروجی', 'با Python اسمت رو بگیر و یک پیام خوشامد چاپ کن.'],
      ['تصمیم‌گیری', 'با شرط بررسی کن عددی که گرفتی زوجه یا فرد.'],
      ['حلقه و شمارنده', 'چند بار ورودی بگیر و تعداد تلاش‌ها رو بشمار.'],
      ['بازی حدس عدد', 'یک عدد تصادفی انتخاب کن و بعد از هر حدس راهنمایی بده.'],
    ],
  },
  {
    title: 'طراحی سایت',
    summary: 'اولین سایتت رو بساز و ظاهرش رو روی گوشی و کامپیوتر تنظیم کن.',
    steps: [
      ['ساختار صفحه', 'با HTML یک عنوان، عکس و چند لینک به صفحه اضافه کن.'],
      ['رنگ و چیدمان', 'با CSS برای کارت‌های پروژه‌ها رنگ و فاصله تنظیم کن.'],
      ['طراحی واکنش‌گرا', 'چیدمان چندستونه رو روی گوشی به یک ستون تبدیل کن.'],
      ['سایت شخصی', 'نمونه‌کارهات رو بچین و با JavaScript دکمهٔ تغییر تم بساز.'],
    ],
  },
  {
    title: 'فرانت‌اند',
    summary: 'از یک صفحهٔ ساده به یک برنامهٔ تحت وب با اجزای تعاملی برس.',
    steps: [
      ['تعامل در مرورگر', 'در یک صفحهٔ HTML و CSS با JavaScript به کلیک پاسخ بده.'],
      ['اجزای رابط کاربری', 'با React یک کارت قابل استفادهٔ دوباره بساز.'],
      ['داده و وضعیت', 'با TypeScript مشخص کن هر کار چه اطلاعاتی داره و وضعیتش رو تغییر بده.'],
      ['برنامهٔ مدیریت کارها', 'افزودن، تکمیل و فیلتر کردن کارها رو به یک فهرست اضافه کن.'],
    ],
  },
  {
    title: 'بک‌اند',
    summary: 'یاد بگیر داده‌ها چطور بین مرورگر، سرور و پایگاه داده جابه‌جا می‌شن.',
    steps: [
      ['داده‌ها در جاوااسکریپت', 'با آرایه و تابع، فهرست چند کتاب رو جست‌وجو کن.'],
      ['اولین سرور', 'با Node.js یک درخواست بگیر و فهرست کتاب‌ها رو به شکل JSON برگردون.'],
      ['پایگاه داده', 'با SQL کتاب‌ها رو در یک جدول ذخیره کن و بر اساس عنوان پیدا کن.'],
      ['کتابخانهٔ کوچک', 'یک API برای ثبت و جست‌وجوی کتاب بساز و ورودی تکراری رو بررسی کن.'],
    ],
  },
  {
    title: 'هوش مصنوعی',
    summary: 'از کار با داده در پایتون تا آزمایش اولین مدل یادگیری ماشین پیش برو.',
    steps: [
      ['پایتون برای داده', 'با فهرست و حلقه در Python میانگین چند اندازه رو حساب کن.'],
      ['آشنایی با داده‌ها', 'با pandas جدول گل‌های زنبق رو بخون و اندازهٔ گلبرگ‌ها رو مقایسه کن.'],
      ['یادگیری ماشین', 'داده‌ها رو به دو بخش آموزش و آزمون تقسیم کن و با scikit-learn مدل بساز.'],
      ['تشخیص نوع گل', 'مدل رو روی گل‌های بخش آزمون امتحان کن و حدس‌های اشتباهش رو پیدا کن.'],
    ],
  },
  {
    title: 'ابزارهای توسعه',
    summary: 'تغییرات پروژه‌ات رو نگه دار و همراه دیگران روی یک کد کار کن.',
    steps: [
      ['خط فرمان', 'پوشهٔ تمرینی بساز و فایلی برای توضیحات پروژه ایجاد کن.'],
      ['ثبت تغییرات', 'با Git اولین نسخه رو ثبت کن و تفاوت دو نسخه رو ببین.'],
      ['کار روی شاخه‌ها', 'روی یک شاخهٔ تازه توضیحات رو ویرایش کن و تغییرات رو ادغام کن.'],
      ['واژه‌نامهٔ گروهی', 'در GitHub برای اضافه کردن یک واژه به فهرست اصطلاحات درخواست تغییر بده.'],
    ],
  },
]
const language = [
  ['python', ['Python', 'شرط و حلقه', 'حل مسئله'], ['python'], ''],
  ['html', ['HTML', 'CSS', 'JavaScript'], ['html-css', 'javascript'], ''],
  ['react', ['JavaScript', 'React', 'TypeScript'], ['javascript', 'react'], 'آشنایی با HTML و CSS'],
  ['db', ['Node.js', 'API', 'SQL'], ['javascript', 'sql'], 'آشنایی با جاوااسکریپت'],
  ['ai', ['Python', 'pandas', 'scikit-learn'], ['python'], 'آشنایی با مبانی پایتون'],
  ['git', ['Git', 'GitHub', 'خط فرمان'], ['git'], ''],
]
const categories = ['پایتون', 'فرانت‌اند', 'بک‌اند', 'ابزارهای توسعه']
const courseDefaults = [
  ['python', 'برنامه‌نویسی پایتون', 0, 'python'],
  ['html-css', 'طراحی وب با HTML و CSS', 1, 'html'],
  ['javascript', 'برنامه‌نویسی جاوااسکریپت', 1, 'js'],
  ['react', 'توسعهٔ وب با React', 1, 'react'],
  ['sql', 'پایگاه داده و SQL', 2, 'db'],
  ['git', 'کنترل نسخه با Git', 3, 'git'],
]

export function defaultSite() {
  const seo = { seoTitle: '', seoDescription: '' }
  return {
    brand: {
      name: 'پی‌تن آکادمی',
      logo: '',
      hero: '',
      banner: '',
      heading: 'برنامه‌نویسی یاد بگیر، آینده‌تو بساز',
      description:
        'از اولین خط کد تا ساخت بازی و طراحی سایت کنارت هستیم. پروژه‌ها رو همین‌جا اجرا کن یا با مدرس خصوصی تمرین کن.',
      about:
        'در پی‌تن آکادمی برنامه‌نویسی رو با کلاس خصوصی و تمرین عملی یاد می‌گیری. برنامهٔ کلاس‌ها، تکالیف و روند یادگیری‌ات در پنل شخصی توست.',
      contact: '',
      phone: '01341561422',
      email: 'p10academy@gmail.com',
      social: '',
      footer: {
        address: 'تهران، ونک، خیابان ونک، پلاک ۱۰',
        hours: 'شنبه تا چهارشنبه، ۷ تا ۲۲',
        phone2: '',
        telegram: '',
        instagram: '',
        whatsapp: '',
        perks: Array.from({ length: 4 }, () => ({ title: '', subtitle: '' })),
        badges: [],
      },
      privacy: '',
      terms: '',
      seoTitle: 'پی‌تن آکادمی | آموزش برنامه‌نویسی پایتون و طراحی وب',
      seoDescription:
        'با کلاس خصوصی پی‌تن آکادمی برنامه‌نویسی یاد بگیر. مسیر مناسب خودت رو پیدا کن، اولین کدت رو آنلاین بنویس و با دوره‌های آیندهٔ پایتون و طراحی وب آشنا شو.',
    },
    categories: [...categories],
    courses: courseDefaults.map(([slug, title, index, art]) => ({
      slug,
      title,
      category: categories[index],
      summary: '',
      image: '',
      art,
      level: '',
      prerequisites: '',
      syllabus: [],
      teacher: '',
      status: 'soon',
      ...seo,
    })),
    paths: pathDefaults.map((original, i) => {
      const [art, skills, courses, prerequisites] = language[i]
      return {
        ...structuredClone(original),
        slug: quizSlugs[i],
        art,
        skills: [...skills],
        courses: [...courses],
        prerequisites,
        projects: [original.steps.at(-1)[0]],
        published: true,
        ...seo,
      }
    }),
    teachers: [],
    articles: [],
    reviews: [],
    projects: [],
  }
}

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const check = (schema) => (value) =>
  object(value) &&
  Object.keys(value).length === Object.keys(schema).length &&
  Object.keys(schema).every((key) => Object.hasOwn(value, key) && schema[key](value[key]))
const list =
  (predicate, max, min = 0) =>
  (value) =>
    Array.isArray(value) && value.length >= min && value.length <= max && value.every(predicate)
const unique = (values) => new Set(values).size === values.length
const choice = (list) => (value) => list.includes(value)
const text =
  (max, required = false, multiline = false) =>
  (value) => {
    if (typeof value !== 'string' || value.length > max || (required && !value.trim())) return false
    const allowed = multiline ? value.replace(/[\t\n\r]/gu, '') : value
    return !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/u.test(allowed) && !/[<>]/u.test(value)
  }
const articleText = (value) =>
  typeof value === 'string' &&
  value.length <= 60000 &&
  !/[\p{Cc}\p{Cs}\u202A-\u202E\u2066-\u2069]/u.test(value.replace(/[\t\n\r]/gu, ''))
const bool = (value) => typeof value === 'boolean'
const slug = (value) =>
  typeof value === 'string' && value.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
const category = text(48, true)
const art = choice(artNames)
const seo = { seoTitle: text(120), seoDescription: text(320) }
const link = (value) => {
  if (value === '') return true
  if (!text(500)(value) || !/^https:\/\//.test(value) || /[\s"\\]/.test(value)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}
const image = (value) => {
  if (value === '') return true
  if (
    typeof value !== 'string' ||
    value.length > 350000 ||
    !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    return false
  const [type, data] = value.split(',')
  if (data.length < 24 || data.length % 4) return false
  const head = atob(data.slice(0, 24))
  if (type === 'data:image/webp;base64')
    return head.startsWith('RIFF') && head.slice(8, 15) === 'WEBPVP8'
  if (type === 'data:image/png;base64')
    return head.startsWith('\x89PNG\r\n\x1a\n') && head.slice(12, 16) === 'IHDR'
  return head.startsWith('\xff\xd8\xff')
}
const date = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value
const phone = (value) =>
  value === '' ||
  (typeof value === 'string' && /^\+?[0-9۰-۹٠-٩ ()-]{5,32}$/u.test(value) && /[0-9۰-۹٠-٩]/u.test(value))
const badge = check({
  title: text(48, true),
  image: (value) => value !== '' && image(value),
  url: (value) => value !== '' && link(value),
})
const footer = check({
  address: text(240),
  hours: text(100),
  phone2: phone,
  telegram: link,
  instagram: link,
  whatsapp: link,
  perks: list(check({ title: text(48), subtitle: text(80) }), 4, 4),
  badges: list(badge, 5),
})
const brand = check({
  name: text(80, true),
  logo: image,
  hero: image,
  heading: text(120, true),
  description: text(500, true, true),
  banner: text(240),
  about: text(6000, false, true),
  contact: text(2000, false, true),
  privacy: text(12000, false, true),
  terms: text(12000, false, true),
  phone,
  email: (value) =>
    value === '' || (text(200)(value) && /^[\w.+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value)),
  social: link,
  ...seo,
})
const course = check({
  slug,
  title: text(80, true),
  category,
  image,
  art,
  summary: text(2400, false, true),
  level: text(90),
  prerequisites: text(800, false, true),
  syllabus: list(text(250, true), 120),
  teacher: (value) => value === '' || slug(value),
  status: choice(['draft', 'soon', 'open']),
  ...seo,
})
const path = check({
  slug,
  title: text(64, true),
  summary: text(1400, false, true),
  art,
  published: bool,
  steps: list(
    (pair) =>
      Array.isArray(pair) &&
      pair.length === 2 &&
      text(120, true)(pair[0]) &&
      text(800, true, true)(pair[1]),
    40,
  ),
  skills: list(text(100, true), 40),
  projects: list(text(180, true), 40),
  courses: list(slug, 80),
  prerequisites: text(800, false, true),
  ...seo,
})
const article = check({
  slug,
  title: text(140, true),
  summary: text(1000, false, true),
  image,
  date,
  body: articleText,
  published: bool,
  category,
  ...seo,
})
const reviewFields = { title: text(120, true), summary: text(1400, true, true), published: bool }
const teacher = check({ ...reviewFields, slug, image })
const review = check(reviewFields)
const project = check({ ...reviewFields, url: link, image })
const collections = {
  courses: [course, 100, 'دوره‌ها'],
  paths: [path, 60, 'مسیرها'],
  articles: [article, 250, 'مقاله‌ها'],
  teachers: [teacher, 60, 'مدرس‌ها'],
  reviews: [review, 200, 'دیدگاه‌ها'],
  projects: [project, 100, 'پروژه‌ها'],
}
export function siteProblem(site) {
  if (!object(site) || Object.keys(site).length !== 8 || !object(site.brand))
    return 'ساختار اطلاعات سایت را بررسی کنید.'
  // Older saved sites share the same identity fields but have no footer settings.
  const { footer: settings, ...identity } = site.brand
  if (!brand(identity)) return 'نام، متن‌ها، نشانی تماس و تصاویر صفحهٔ اصلی را بررسی کنید.'
  if (Object.hasOwn(site.brand, 'footer') && !footer(settings))
    return 'اطلاعات پاورقی را بررسی کنید. برای هر نماد، نام، تصویر و لینک استعلام با https لازم است.'
  if (!list(category, 40, 1)(site.categories) || !unique(site.categories.map((item) => item.trim())))
    return 'حداقل یک دسته لازم است. نام دسته‌ها باید یکتا باشد.'
  for (const [key, [test, maximum, title]] of Object.entries(collections)) {
    const items = site[key]
    if (!list(test, maximum)(items))
      return (
        'در بخش «' +
        title +
        '» مقدار نامعتبر یا بیش از حد مجاز وجود دارد. فیلدهای الزامی و طول متن را بررسی کنید.'
      )
    const slugs = items.map((i) => i.slug).filter(Boolean)
    if (!unique(slugs)) return 'نشانی تکراری در بخش «' + title + '» وجود دارد.'
  }
  if (quizSlugs.some((id, i) => site.paths[i]?.slug !== id))
    return 'نشانی و جایگاه شش مسیر اصلی ثابت است. برای پنهان کردن، انتشار را خاموش کنید.'
  const subjects = site.courses
    .filter((c) => c.status !== 'draft')
    .map((c) => c.title.trim().normalize('NFC'))
  if (
    !unique(subjects) ||
    subjects.some(
      (title) => title.startsWith('کلاس خصوصی برنامه‌نویسی') || title === 'مشاورهٔ کلاس خصوصی',
    )
  )
    return 'برای هر دورهٔ عمومی عنوانی متمایز از دوره‌های دیگر و درخواست کلاس خصوصی انتخاب کنید.'
  if (site.courses.some((c) => !site.categories.includes(c.category)))
    return 'دستهٔ هر دوره را مشخص کنید.'
  if (site.courses.some((c) => c.teacher && !site.teachers.some((t) => t.slug === c.teacher)))
    return 'مدرس دوره در فهرست مدرس‌ها نیست.'
  if (site.paths.some((p) => p.published && (!p.steps.length || !p.summary.trim())))
    return 'برای انتشار مسیر، معرفی و حداقل یک گام لازم است.'
  if (
    site.paths.some(
      (p) => !unique(p.courses) || p.courses.some((slug) => !site.courses.some((c) => c.slug === slug)),
    )
  )
    return 'دوره‌های مرتبط با مسیر را بررسی کنید.'
  if (site.articles.some((a) => a.published && (!a.body.trim() || !a.summary.trim())))
    return 'برای انتشار مقاله، خلاصه و متن را وارد کنید.'
  return ''
}

export const validSite = (site) => siteProblem(site) === ''

// Never expose teacher-only records, their media, or links to hidden content.
export function publicSite(site) {
  const teachers = site.teachers.filter((t) => t.published)
  const courses = site.courses
    .filter((c) => c.status !== 'draft')
    .map((c) => ({ ...c, teacher: teachers.some((t) => t.slug === c.teacher) ? c.teacher : '' }))
  return {
    brand: site.brand,
    categories: site.categories,
    teachers,
    courses,
    paths: site.paths
      .filter((p) => p.published)
      .map((p) => ({ ...p, courses: p.courses.filter((slug) => courses.some((c) => c.slug === slug)) })),
    articles: site.articles.filter((a) => a.published),
    reviews: site.reviews.filter((r) => r.published),
    projects: site.projects.filter((p) => p.published),
  }
}
