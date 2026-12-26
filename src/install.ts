type Installer = Event & { prompt: () => Promise<unknown> }
let install: Installer | undefined
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  install = event as Installer
})
export async function installApp() {
  if (!install) return false
  await install.prompt()
  install = undefined
  return true
}
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {})
}
