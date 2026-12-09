import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './App.tsx'
import { applyInitialTheme } from '@/components/theme-toggle'
import { aplicarMarcaInicial } from '@/context/brand'
import { sincronizarCorDaBarra } from '@/lib/barra-status'
import { aplicarManifesto } from '@/lib/manifesto'

// Depois de um deploy, uma aba antiga pode pedir um chunk que não existe mais: recarrega uma vez para pegar a versão nova.
window.addEventListener('vite:preloadError', (evento) => {
  evento.preventDefault()
  try {
    if (sessionStorage.getItem('recarregou-chunk')) return
    sessionStorage.setItem('recarregou-chunk', '1')
  } catch {
    /* sem armazenamento: recarrega mesmo assim */
  }
  window.location.reload()
})

applyInitialTheme()
aplicarMarcaInicial()
sincronizarCorDaBarra()
aplicarManifesto(window.location.pathname)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
