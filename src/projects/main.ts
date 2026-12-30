import './gallery.css'

const projects = [
  {
    slug: 'guess',
    title: 'بازی حدس عدد',
    language: 'Python',
    color: '#d7edff',
    art: '<rect x="20" y="20" width="64" height="64" rx="18" fill="#2360ad"/><rect x="17" y="13" width="64" height="64" rx="18" fill="#418bf4"/><path d="M38 37a11 11 0 1 1 18 8q-7 4-7 8" stroke="white" stroke-width="8" fill="none"/><circle cx="49" cy="65" r="4.5" fill="white"/><path d="m73 58 5 11 12 3-10 7 1 12-10-7-11 4 4-11-7-9 12 1Z" fill="#ffc313"/>',
  },
  {
    slug: 'calculator',
    title: 'ماشین حساب',
    language: 'JavaScript',
    color: '#fff0c6',
    art: '<rect x="20" y="12" width="62" height="78" rx="12" fill="#bc5e14"/><rect x="18" y="7" width="62" height="78" rx="12" fill="#ffb22b"/><rect x="25" y="15" width="48" height="22" rx="6" fill="#203157"/><path d="M37 44v13m-7-6h14m11 0h13M32 65l10 10m0-10L32 75" stroke="white" stroke-width="5"/><rect x="50" y="61" width="22" height="18" rx="5" fill="#203157"/><path d="M56 67h10m0 6H56" stroke="white" stroke-width="3"/>',
  },
  {
    slug: 'profile',
    title: 'کارت پروفایل',
    language: 'HTML + CSS',
    color: '#e6e1ff',
    art: '<rect x="9" y="25" width="84" height="58" rx="13" fill="#6651be"/><rect x="7" y="20" width="84" height="58" rx="13" fill="white"/><circle cx="30" cy="42" r="10" fill="#7159de"/><path d="M14 66a16 14 0 1 1 32 0Z" fill="#7159de"/><path d="M55 40h24m-24 11h18" stroke="#a695f8" stroke-width="5"/><circle cx="76" cy="70" r="14" fill="#5138b6"/><path d="m69 70 5 5 9-10" fill="none" stroke="#fff" stroke-width="4"/>',
  },
  {
    slug: 'tic',
    title: 'دوز دونفره',
    language: 'JavaScript',
    color: '#c6f6ec',
    art: '<rect x="13" y="16" width="76" height="76" rx="13" fill="#087968"/><rect x="10" y="10" width="76" height="76" rx="13" fill="#11a78f"/><path d="M36 15v66m24-66v66M15 36h66M15 60h66" stroke="#89e9d5" stroke-width="2"/><path d="M17 17l12 12m0-12L17 29m25 13 12 12m0-12L42 54m24 12 12 12m0-12L66 78" stroke="white" stroke-width="4"/><g stroke="#ffe36c" stroke-width="4" fill="none"><circle cx="72" cy="23" r="7"/><circle cx="23" cy="72" r="7"/></g>',
  },
  {
    slug: 'portfolio',
    title: 'وب‌سایت شخصی',
    language: 'HTML + CSS',
    color: '#ffe4da',
    art: '<rect x="9" y="22" width="86" height="63" rx="11" fill="#d9704b"/><rect x="6" y="15" width="86" height="64" rx="11" fill="white"/><path d="M6 32v-6q0-11 11-11h64q11 0 11 11v6Z" fill="#f58961"/><path d="M16 24h1m7 0h1m7 0h1" stroke="#fff" stroke-width="4"/><path d="M19 46h29m-29 8h18" stroke="#263b66" stroke-width="5"/><rect x="55" y="41" width="28" height="28" rx="7" fill="#ffba96"/><path d="M20 67h13" stroke="#f58961" stroke-width="7"/><path d="m66 56 5 30 7-7 7 11 7-5-8-10 9-5Z" fill="#182d52" stroke="white" stroke-width="2"/>',
  },
  {
    slug: 'chart',
    title: 'نمودار داده‌ها',
    language: 'Python',
    color: '#d9edfc',
    art: '<rect x="10" y="49" width="20" height="36" rx="6" fill="#f09c24"/><rect x="39" y="35" width="20" height="50" rx="6" fill="#8254e2"/><rect x="68" y="19" width="20" height="66" rx="6" fill="#3486ec"/><path d="M16 55v19m29-33v33m29-48v48" stroke="white" stroke-opacity=".4" stroke-width="4"/><path d="M11 39 31 21l8 5 19-15m-12 0h12v11" stroke-width="5" stroke="#1a3a6f" fill="none"/>',
  },
] as const

export type Project = (typeof projects)[number]

const icon = (d: string) =>
  '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + d + '"/></svg>'
const tile = (project: Project) => `
  <button data-project="${project.slug}" aria-haspopup="dialog">
    <svg class="pr-art" aria-hidden="true" viewBox="0 0 100 100">
      <rect width="100" height="100" rx="21" fill="${project.color}"/>
      <g stroke-linecap="round" stroke-linejoin="round">${project.art}</g>
    </svg>
    <span><b>${project.title}</b><small dir="ltr" lang="en">${project.language}</small></span>
    ${icon('M20 12H4m7-7-7 7 7 7')}
  </button>`

export function bindProjects() {
  const gallery = document.querySelector<HTMLElement>('#projects')!
  gallery.innerHTML = `
   <h2 id="projects-title">${icon('M3 6a2 2 0 0 1 2-2h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2ZM3 9h18M7 13l2 2-2 2m5 0h4')}پروژه‌های تعاملی</h2>
   <p>یک پروژه رو انتخاب کن، کدش رو تغییر بده و نتیجه رو همین‌جا ببین.</p>
   <div class="pr-tiles">${projects.map(tile).join('')}</div>
   <p role="status" hidden></p>`
  const notice = gallery.querySelector<HTMLElement>('[role=status]')!
  let loading = false
  async function open(key: unknown) {
    const project = projects.find((p) => p.slug === key)
    if (!project || loading || document.querySelector('dialog[open]')) return
    loading = true
    notice.hidden = false
    notice.textContent = 'در حال آماده‌سازی پروژه…'
    try {
      const { openProject } = await import('./studio')
      notice.hidden = true
      if (!document.querySelector('dialog[open]')) openProject(project)
    } catch {
      notice.hidden = false
      notice.textContent = 'پروژه باز نشد. اتصال اینترنت رو بررسی کن و دوباره تلاش کن.'
    } finally {
      loading = false
    }
  }
  gallery.addEventListener('click', (e) => {
    if (e.target instanceof Element)
      void open(e.target.closest<HTMLElement>('[data-project]')?.dataset.project)
  })
  window.addEventListener('p10-open-project', (e) => void open((e as CustomEvent).detail))
  void open(new URLSearchParams(location.search).get('project'))
}
