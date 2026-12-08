import { api } from '@/lib/api'
import { detectarPlataforma, estaInstalado } from '@/lib/instalar-app'

// Avisos de novo pedido no aparelho do lojista (Web Push). Funcionam com o app fechado:
// Android e computador (Chrome, Edge, Firefox) e iPhone/iPad com iOS 16.4+ e o painel instalado na tela de início.

export type EstadoAvisos =
  | 'carregando'
  | 'instalar-ios' // iPhone no Safari: só funciona com o painel instalado na tela de início
  | 'sem-suporte' // navegador sem Web Push
  | 'sem-app' // service worker não registrado (ex.: npm run dev); só funciona no build publicado
  | 'nao-configurado' // a API não tem as chaves VAPID
  | 'bloqueado' // a pessoa negou a permissão; só dá para liberar nas configurações do aparelho
  | 'desativado'
  | 'ativado'

interface Ambiente {
  temPush: boolean
  ios: boolean
  instalado: boolean
}

/** O que dá para fazer neste aparelho, antes de consultar a API e o service worker. */
export function estadoDoAmbiente({ temPush, ios, instalado }: Ambiente): EstadoAvisos | null {
  if (ios && !instalado) return 'instalar-ios'
  if (!temPush) return 'sem-suporte'
  return null
}

/** Chave VAPID (base64 url-safe) no formato que o navegador pede em pushManager.subscribe. */
export function chaveParaBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const bruto = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(new ArrayBuffer(bruto.length))
  for (let i = 0; i < bruto.length; i++) bytes[i] = bruto.charCodeAt(i)
  return bytes
}

function mesmaChave(atual: ArrayBuffer | null, nova: Uint8Array) {
  if (!atual) return false
  const bytes = new Uint8Array(atual)
  return bytes.length === nova.length && bytes.every((b, i) => b === nova[i])
}

/** Explica por que o navegador recusou a ativação. O erro técnico completo vai para o console. */
export function mensagemDeErro(err: unknown): string {
  switch (err instanceof Error ? err.name : '') {
    case 'NotAllowedError':
      return 'O navegador não permitiu os avisos. Libere as notificações deste site nas configurações do navegador e tente de novo.'
    case 'AbortError':
      return (
        'O navegador não conseguiu se registrar no serviço de avisos. Janelas anônimas não recebem avisos; no Brave, ' +
        'ative "Usar os serviços do Google para mensagens push" em brave://settings/privacy e tente de novo.'
      )
    case 'InvalidAccessError':
      return 'A chave de avisos configurada no servidor é inválida (VAPID_PUBLIC_KEY).'
    default:
      return 'Não foi possível ativar os avisos neste aparelho. Tente de novo.'
  }
}

export function ambienteAtual(): Ambiente {
  return {
    temPush: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    ios: detectarPlataforma({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints }) === 'ios',
    instalado: estaInstalado(window),
  }
}

/** Inscrição atual deste aparelho (null = avisos desativados aqui ou sem service worker). */
export async function inscricaoAtual(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null
  const registro = await navigator.serviceWorker.getRegistration()
  return (await registro?.pushManager.getSubscription()) ?? null
}

function paraApi(inscricao: PushSubscription) {
  const json = inscricao.toJSON()
  return { endpoint: inscricao.endpoint, keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' } }
}

/**
 * Ativa os avisos. Chame direto do clique: o iPhone só mostra o pedido de permissão em resposta a um toque,
 * por isso a chave pública já precisa ter sido buscada antes.
 */
export async function ativarAvisos(chavePublica: string): Promise<EstadoAvisos> {
  const permissao = await Notification.requestPermission()
  if (permissao === 'denied') return 'bloqueado'
  if (permissao !== 'granted') return 'desativado' // fechou o pedido sem escolher

  const registro = await navigator.serviceWorker.ready
  const chave = chaveParaBytes(chavePublica)

  // Inscrição antiga feita com outra chave (ex.: chaves VAPID trocadas) não recebe mais nada: refaz.
  let inscricao = await registro.pushManager.getSubscription()
  if (inscricao && !mesmaChave(inscricao.options.applicationServerKey, chave)) {
    await inscricao.unsubscribe()
    inscricao = null
  }
  inscricao ??= await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave })

  try {
    await api.ativarPush(paraApi(inscricao))
  } catch (err) {
    await inscricao.unsubscribe().catch(() => {}) // sem registro na API, não fica "meio ativado"
    throw err
  }
  return 'ativado'
}

/** Desativa os avisos neste aparelho (na API e no navegador). */
export async function desativarAvisos() {
  const inscricao = await inscricaoAtual()
  if (!inscricao) return
  await api.cancelarPush(inscricao.endpoint).catch(() => {}) // se a API falhar, ela remove sozinha no próximo envio
  await inscricao.unsubscribe()
}

/** Reenvia a inscrição que já existe (refaz o registro se a API o perdeu). Nunca lança erro. */
export async function sincronizarInscricao(inscricao: PushSubscription) {
  await api.ativarPush(paraApi(inscricao)).catch(() => {})
}
