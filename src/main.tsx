import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'
import './upgrades.css'
import './install'

document.documentElement.dataset.theme = localStorage.getItem('p10-theme') === 'dark' ? 'dark' : 'light'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
