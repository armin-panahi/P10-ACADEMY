export type BrandFooter = {
  address: string
  hours: string
  phone2: string
  telegram: string
  instagram: string
  whatsapp: string
  perks: { title: string; subtitle: string }[]
  badges: { title: string; image: string; url: string }[]
}

export type Brand = {
  name: string
  logo: string
  hero: string
  heading: string
  description: string
  banner: string
  about: string
  contact: string
  phone: string
  email: string
  social: string
  footer?: BrandFooter
  seoTitle: string
  seoDescription: string
  privacy: string
  terms: string
}

export type Art = 'python' | 'html' | 'js' | 'react' | 'db' | 'git' | 'ai'

type Page = {
  title: string
  slug: string
  summary: string
  seoTitle: string
  seoDescription: string
}

export type Course = Page & {
  category: string
  image: string
  art: Art
  level: string
  prerequisites: string
  syllabus: string[]
  teacher: string
  status: 'soon' | 'open' | 'draft'
}

export type Path = Page & {
  steps: [string, string][]
  skills: string[]
  prerequisites: string
  projects: string[]
  courses: string[]
  art: Art
  published: boolean
}

export type Article = Page & {
  category: string
  body: string
  image: string
  date: string
  published: boolean
}

export type Review = {
  title: string
  summary: string
  published: boolean
}

export type Teacher = Review & { slug: string; image: string }
export type Project = Review & { url: string; image: string }

export type Site = {
  brand: Brand
  categories: string[]
  courses: Course[]
  paths: Path[]
  articles: Article[]
  teachers: Teacher[]
  reviews: Review[]
  projects: Project[]
}

export type SiteState = {
  revision: string
  site: Site
}
