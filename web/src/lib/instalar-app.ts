// Regras do convite "Instale o app" (PWA).
// - Android/Chrome: o navegador dispara `beforeinstallprompt` e o botão abre a instalação nativa.
// - iPhone/iPad: não existe esse evento; mostramos o passo a passo do Safari (Compartilhar → Adicionar à Tela de Início).

export const DISPENSA_KEY = 'saborDeMae:instalarDispensado'
export const DISPENSA_PAINEL_KEY = 'saborDeMae:instalarPainelDispensado'
/** Depois de "Agora não", o convite volta só depois deste prazo. */
export const DIAS_DISPENSADO = 14
const DIA_MS = 24 * 60 * 60 * 1000

export type Plataforma = 'ios' | 'outra'

interface InfoNavegador {
  userAgent: string
  maxTouchPoints: number
}

/** iPhone, iPod ou iPad (o iPad recente se apresenta como Mac, mas tem tela de toque). */
export function detectarPlataforma({ userAgent, maxTouchPoints }: InfoNavegador): Plataforma {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios'
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return 'ios'
  return 'outra'
}

/** No iPhone, só o Safari consegue adicionar à tela de início (Chrome e outros no iOS não instalam PWA de forma confiável). */
export function ehSafariIos(userAgent: string) {
  return !/CriOS|FxiOS|EdgiOS|OPiOS|GSA|Instagram|FBAN|FBAV/i.test(userAgent)
}

/** O app já está aberto como aplicativo instalado? */
export function estaInstalado(win: Pick<Window, 'matchMedia'> & { navigator: Navigator & { standalone?: boolean } }) {
  return win.matchMedia('(display-mode: standalone)').matches || win.navigator.standalone === true
}

export function foiDispensadoRecentemente(valor: string | null, agora = Date.now()) {
  const quando = Number(valor)
  if (!valor || !Number.isFinite(quando)) return false
  return agora - quando < DIAS_DISPENSADO * DIA_MS
}
