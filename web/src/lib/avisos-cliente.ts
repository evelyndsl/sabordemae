import { api } from '@/lib/api'
import {
  CLIENTE_KEY,
  clienteUsaAvisos,
  fixarUsoDoPainel,
  inscricaoAtual,
  marcarUso,
  obterInscricao,
  painelUsaAvisos,
  paraApi,
  type EstadoAvisos,
} from '@/lib/avisos-push'

// Avisos de andamento do pedido para o cliente. Ele ativa uma vez, no app instalado; depois cada pedido
// aberto neste aparelho é ligado aos avisos sozinho.

/** Ativa os avisos (chame direto do clique) e, se houver, já liga o pedido aberto. */
export async function ativarAvisosCliente(chavePublica: string, codigo?: string): Promise<EstadoAvisos> {
  const permissao = await Notification.requestPermission()
  if (permissao === 'denied') return 'bloqueado'
  if (permissao !== 'granted') return 'desativado'

  fixarUsoDoPainel((await inscricaoAtual()) !== null)
  const inscricao = await obterInscricao(chavePublica)
  if (codigo) await api.ativarPushCliente(codigo, paraApi(inscricao))
  marcarUso(CLIENTE_KEY, true)
  return 'ativado'
}

/** Liga o pedido a este aparelho, se o cliente já ativou os avisos. Nunca pede permissão nem lança erro. */
export async function vincularPedido(codigo: string) {
  try {
    if (!clienteUsaAvisos() || !('Notification' in window) || Notification.permission !== 'granted') return
    let inscricao = await inscricaoAtual()
    if (!inscricao) {
      const { chavePublica } = await api.chavePushCliente()
      if (!chavePublica) return
      inscricao = await obterInscricao(chavePublica)
    }
    await api.ativarPushCliente(codigo, paraApi(inscricao))
  } catch (err) {
    console.error('Avisos do pedido:', err) // tenta de novo na próxima vez que o pedido for aberto
  }
}

export async function desativarAvisosCliente() {
  const inscricao = await inscricaoAtual()
  const doPainel = painelUsaAvisos()
  marcarUso(CLIENTE_KEY, false)
  if (!inscricao) return
  await api.cancelarPushCliente(inscricao.endpoint).catch(() => {}) // se a API falhar, o pedido finalizado limpa
  if (!doPainel) await inscricao.unsubscribe()
}
