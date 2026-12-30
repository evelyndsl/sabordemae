import type { PedidoAdmin } from '@/types/types'

type PedidoOrdenavel = Pick<PedidoAdmin, 'status' | 'horarioAgendado' | 'criadoEm'>

// Data de entrega: a agendada; em "assim que ficar pronto", o momento em que o pedido foi feito.
const dataDeEntrega = (p: PedidoOrdenavel) => Date.parse(p.horarioAgendado ?? p.criadoEm)

/**
 * Ordem da lista do painel: primeiro os pedidos ainda não finalizados, depois os finalizados.
 * Em cada grupo, quanto mais longe a data de entrega, mais no topo.
 */
export function ordenarPedidos<T extends PedidoOrdenavel>(lista: readonly T[]): T[] {
  return [...lista].sort(
    (a, b) =>
      Number(a.status === 'FINALIZADO') - Number(b.status === 'FINALIZADO') ||
      dataDeEntrega(b) - dataDeEntrega(a),
  )
}
