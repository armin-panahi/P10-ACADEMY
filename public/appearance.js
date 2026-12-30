// Apply the visitor's preference before the public page paints. The portals use their own theme.
try {
  const preference = localStorage.getItem('p10-public-theme')
  if (preference === 'dark' || (!preference && matchMedia('(prefers-color-scheme: dark)').matches))
    document.documentElement.dataset.theme = 'dark'
} catch {
  // Storage is optional.
}
