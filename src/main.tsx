import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'
import './upgrades.css'
import { setTheme } from './install'
import './pwa.css'

setTheme(localStorage.getItem('p10-theme') === 'dark' ? 'dark' : 'light')
if (new URLSearchParams(location.search).get('view') === 'student') {
  document.title = 'پنل دانش‌آموز | P10 Academy'
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', '/student.webmanifest')
  document
    .querySelector('meta[name="apple-mobile-web-app-title"]')
    ?.setAttribute('content', 'P10 دانش‌آموز')
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
