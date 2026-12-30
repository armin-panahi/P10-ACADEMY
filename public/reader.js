const progress = document.querySelector('#steps-complete')
if (progress) {
  const steps = [...document.querySelectorAll('input[data-progress]')]
  const sync = () => {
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
