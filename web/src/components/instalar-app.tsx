import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Share, SquarePlus, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useConsentimento } from '@/lib/consentimento'
import {
  DISPENSA_KEY,
  detectarPlataforma,
  ehSafariIos,
  estaInstalado,
  foiDispensadoRecentemente,
} from '@/lib/instalar-app'

/** Evento do Chrome/Android que permite abrir a instalação nativa quando quisermos. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function lerDispensa() {
  try {
    return localStorage.getItem(DISPENSA_KEY)
  } catch {
    return null
  }
}

/**
 * Convite para instalar o app na tela inicial. Aparece só para o cliente (fora do painel),
 * depois que ele respondeu o aviso de cookies, e some por 14 dias ao tocar em "Agora não".
 */
export function InstalarApp() {
  const { pathname } = useLocation()
  const consentimento = useConsentimento()
  const [eventoAndroid, setEventoAndroid] = useState<BeforeInstallPromptEvent | null>(null)
  const [dispensado, setDispensado] = useState(() => foiDispensadoRecentemente(lerDispensa()))
  const [ios] = useState(
    () =>
      detectarPlataforma({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints }) === 'ios' &&
      ehSafariIos(navigator.userAgent),
  )
  const [instalado, setInstalado] = useState(() => estaInstalado(window))

  useEffect(() => {
    function aoPoderInstalar(e: Event) {
      e.preventDefault() // segura a barrinha padrão do Chrome; o nosso convite assume
      setEventoAndroid(e as BeforeInstallPromptEvent)
    }
    function aoInstalar() {
      setInstalado(true)
      setEventoAndroid(null)
    }
    window.addEventListener('beforeinstallprompt', aoPoderInstalar)
    window.addEventListener('appinstalled', aoInstalar)
    return () => {
      window.removeEventListener('beforeinstallprompt', aoPoderInstalar)
      window.removeEventListener('appinstalled', aoInstalar)
    }
  }, [])

  if (
    instalado ||
    dispensado ||
    consentimento === null || // o aviso de cookies ainda está na tela
    pathname.startsWith('/admin') ||
    (!eventoAndroid && !ios)
  )
    return null

  function dispensar() {
    setDispensado(true)
    try {
      localStorage.setItem(DISPENSA_KEY, String(Date.now()))
    } catch {
      /* sem armazenamento o convite volta na próxima visita */
    }
  }

  async function instalar() {
    if (!eventoAndroid) return
    await eventoAndroid.prompt()
    const { outcome } = await eventoAndroid.userChoice
    setEventoAndroid(null) // o evento só pode ser usado uma vez
    if (outcome === 'dismissed') dispensar()
  }

  return (
    <section className="cookie-banner" role="region" aria-label="Instalar o aplicativo">
      <div className="cookie-banner__inner">
        <div className="cookie-banner__text">
          <Smartphone className="size-4 shrink-0" aria-hidden="true" />
          {ios ? (
            <span>
              Instale o app no seu iPhone: toque em <Share className="instalar-app__icone" aria-label="Compartilhar" />{' '}
              <b>Compartilhar</b> e depois em <SquarePlus className="instalar-app__icone" aria-hidden="true" />{' '}
              <b>Adicionar à Tela de Início</b>.
            </span>
          ) : (
            <span>Instale o app na tela inicial e faça seus pedidos com um toque.</span>
          )}
        </div>
        <div className="cookie-banner__actions">
          <Button variant="outline" onClick={dispensar}>
            {ios ? 'Entendi' : 'Agora não'}
          </Button>
          {!ios && <Button onClick={instalar}>Instalar</Button>}
        </div>
      </div>
    </section>
  )
}
