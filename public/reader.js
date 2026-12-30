const progress = document.querySelector('#steps-complete')
if (progress) {
  const steps = [...document.querySelectorAll('input[data-progress]')]
  const fa = (n) => n.toLocaleString('fa-IR')
  const weekly = document.querySelector('#weekly-hours')
  const next = document.querySelector('#next-step')
  const key = 'p10-hours:' + steps[0].dataset.progress
  try {
    const hours = Number(localStorage.getItem(key))
    if (Number.isInteger(hours) && hours >= 1 && hours <= 14) weekly.value = String(hours)
  } catch {}
  function plan() {
    const hours = Number(weekly.value)
    const remaining = steps.filter((s) => !s.checked).length * 4
    const label = fa(hours) + ' ساعت'
    document.querySelector('#weekly-label').textContent = label
    weekly.setAttribute('aria-valuetext', label)
    document.querySelector('#remaining-time').textContent = remaining
      ? 'حدود ' +
        fa(Math.ceil(remaining / hours)) +
        ' هفته تا پایان مسیر · ' +
        fa(remaining) +
        ' ساعت تمرین'
      : 'همهٔ گام‌ها رو کامل کردی.'
  }
  weekly.oninput = plan
  weekly.onchange = () => {
    try {
      localStorage.setItem(key, weekly.value)
    } catch {}
  }
  const sync = () => {
    plan()
    const first = steps.findIndex((s) => !s.checked)
    next.hidden = first < 0
    next.href = '#step-' + (first + 1)
    steps.forEach((s, i) => {
      s.closest('li').classList.toggle('current', i === first)
      s.closest('li').classList.toggle('done', s.checked)
    })
    const done = steps.filter((box) => box.checked).length
    progress.value = done
    document.querySelector('#step-summary').textContent =
      done === steps.length
        ? 'آفرین! همهٔ گام‌های این مسیر رو کامل کردی.'
        : done.toLocaleString('fa-IR') + ' از ' + steps.length.toLocaleString('fa-IR') + ' گام کامل شده'
  }
  window.addEventListener('p10-progress-change', sync)
  window.addEventListener('pageshow', sync)
  document.addEventListener('change', sync)
  sync()
  const { quiz, custom } = JSON.parse(document.querySelector('#check-data').textContent)
  const work = document.querySelector('#check-work')
  const el = (tag, text = '') => {
    const n = document.createElement(tag)
    n.textContent = text
    return n
  }
  function assess() {
    const form = el('form')
    quiz.forEach(([question, answers], i) => {
      const group = el('fieldset')
      group.append(el('legend', fa(i + 1) + ' · ' + question))
      answers.forEach((text, j) => {
        const label = el('label')
        const option = el('input')
        option.type = 'radio'
        option.name = 'check' + i
        option.value = String(j)
        option.required = true
        const answer = el('bdi', text)
        label.append(option, answer)
        group.append(label)
      })
      form.append(group)
    })
    const send = el('button', 'دیدن پیشنهاد')
    send.className = 'btn yellow'
    form.append(send)
    form.onsubmit = (e) => {
      e.preventDefault()
      const answers = new FormData(form)
      const correct = quiz.map(([, , index], i) => Number(answers.get('check' + i)) === index)
      const miss = correct.indexOf(false)
      const start = miss === -1 ? Math.min(quiz.length, steps.length - 1) : miss
      const title = steps[start].labels[0].querySelector('b').textContent
      const summary = el(
        'strong',
        custom
          ? 'نتیجهٔ خودارزیابی'
          : fa(correct.filter(Boolean).length) + ' از ' + fa(quiz.length) + ' پاسخ درست',
      )
      summary.tabIndex = -1
      const link = el('a', 'پیشنهاد شروع از گام ' + fa(start + 1) + ' · ' + title)
      link.href = '#step-' + (start + 1)
      link.className = 'other'
      const retry = el('button', 'آزمون دوباره')
      retry.className = 'btn outline'
      retry.onclick = () => {
        assess()
        work.querySelector('input').focus()
      }
      work.replaceChildren(summary, link)
      if (!custom)
        correct.forEach((ok, i) => {
          if (ok) return
          const [, options, index] = quiz[i]
          const hint = el('p', 'پاسخ سؤال ' + fa(i + 1) + ' · ')
          hint.append(el('bdi', options[index]))
          work.append(hint)
        })
      work.append(retry)
      summary.focus()
    }
    work.replaceChildren(form)
  }
  assess()
}
const query = document.querySelector('.reader-search input')
if (query) {
  const category = document.querySelector('.reader-search select')
  const posts = [...document.querySelectorAll('[data-post]')]
  const normalize = (s) =>
    s
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[أإآ]/g, 'ا')
      .replace(/[^\p{L}\p{N}]+/gu, '')
  function filter() {
    const words = query.value.split(/\s+/).map(normalize)
    let count = 0
    for (const post of posts) {
      const text = normalize(post.textContent)
      post.hidden =
        (category.value && post.dataset.post !== category.value) || !words.every((w) => text.includes(w))
      if (!post.hidden) count++
    }
    document.querySelector('#matches-posts').textContent = count
      ? count.toLocaleString('fa-IR') + ' مقاله'
      : 'مقاله‌ای پیدا نشد. عبارت جست‌وجو یا دسته رو تغییر بده.'
  }
  if (posts.length) {
    query.oninput = category.onchange = filter
    filter()
  } else query.parentElement.hidden = true
}
