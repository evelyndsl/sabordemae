import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Share, SquarePlus, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useConsentimento } from '@/lib/consentimento'
import {
  DISPENSA_KEY,
  DISPENSA_PAINEL_KEY,
  detectarPlataforma,
  ehSafariIos,
  estaInstalado,
  foiDispensadoRecentemente,
} from '@/lib/instalar-app'
import { MANIFESTO_PAINEL, manifestoDaRota } from '@/lib/manifesto'

/** Evento do Chrome/Android que permite abrir a instalação nativa quando quisermos. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const ehRotaDoPainel = (pathname: string) => manifestoDaRota(pathname) === MANIFESTO_PAINEL

function lerDispensa(chave: string) {
  try {
    return localStorage.getItem(chave)
  } catch {
    return null
  }
}

/**
 * Convite para instalar o app na tela inicial. Fora do painel oferece o app do cliente (depois de ele
 * responder o aviso de cookies); em /admin oferece o app do painel, então só vê quem conhece a rota.
 * Some por 14 dias ao tocar em "Agora não".
 */
export function InstalarApp() {
  const { pathname } = useLocation()
  const consentimento = useConsentimento()
  const painel = ehRotaDoPainel(pathname)
  const chaveDispensa = painel ? DISPENSA_PAINEL_KEY : DISPENSA_KEY
  // O evento instala o app do manifesto que estava na página quando ele chegou.
  const [evento, setEvento] = useState<{ prompt: BeforeInstallPromptEvent; painel: boolean } | null>(null)
  const [dispensadoAgora, setDispensadoAgora] = useState<string>()
  const eventoAndroid = evento?.painel === painel ? evento.prompt : null
  const dispensado = dispensadoAgora === chaveDispensa || foiDispensadoRecentemente(lerDispensa(chaveDispensa))
  const [ios] = useState(
    () =>
      detectarPlataforma({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints }) === 'ios' &&
      ehSafariIos(navigator.userAgent),
  )
  const [instalado, setInstalado] = useState(() => estaInstalado(window))

  useEffect(() => {
    function aoPoderInstalar(e: Event) {
      e.preventDefault() // segura a barrinha padrão do Chrome; o nosso convite assume
      setEvento({ prompt: e as BeforeInstallPromptEvent, painel: ehRotaDoPainel(window.location.pathname) })
    }
    function aoInstalar() {
      setInstalado(true)
      setEvento(null)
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
    (!painel && consentimento === null) || // o aviso de cookies ainda está na tela
    (!eventoAndroid && !ios)
  )
    return null

  function dispensar() {
    setDispensadoAgora(chaveDispensa)
    try {
      localStorage.setItem(chaveDispensa, String(Date.now()))
    } catch {
      /* sem armazenamento o convite volta na próxima visita */
    }
  }

  async function instalar() {
    if (!eventoAndroid) return
    await eventoAndroid.prompt()
    const { outcome } = await eventoAndroid.userChoice
    setEvento(null) // o evento só pode ser usado uma vez
    if (outcome === 'dismissed') dispensar()
  }

  return (
    <section className="cookie-banner" role="region" aria-label="Instalar o aplicativo">
      <div className="cookie-banner__inner">
        <div className="cookie-banner__text">
          <Smartphone className="size-4 shrink-0" aria-hidden="true" />
          {ios ? (
            <span>
              Instale {painel ? 'o painel' : 'o app'} no seu iPhone: toque em <Share className="instalar-app__icone" aria-label="Compartilhar" />{' '}
              <b>Compartilhar</b> e depois em <SquarePlus className="instalar-app__icone" aria-hidden="true" />{' '}
              <b>Adicionar à Tela de Início</b>.
            </span>
          ) : (
            <span>
              {painel
                ? 'Instale o painel na tela inicial para acompanhar os pedidos.'
                : 'Instale o app na tela inicial e faça seus pedidos com um toque.'}
            </span>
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
