import { describe, expect, it } from 'vitest'
import { ordenarPedidos } from '@/lib/ordenar-pedidos'
import type { StatusPedido } from '@/types/types'

const pedido = (codigo: string, criadoEm: string, horarioAgendado: string | null = null, status: StatusPedido = 'AGUARDANDO') => ({
  codigo,
  criadoEm,
  horarioAgendado,
  status,
})

const codigos = (lista: ReturnType<typeof pedido>[]) => ordenarPedidos(lista).map((p) => p.codigo)

describe('ordenarPedidos', () => {
  it('pedido agendado para daqui a 3 dias fica acima de um "assim que ficar pronto" feito depois', () => {
    const agendado = pedido('AGENDADO', '2026-12-30T15:00:00Z', '2027-01-02T15:00:00Z')
    const pronto = pedido('PRONTO', '2026-12-30T16:00:00Z')

    expect(codigos([pronto, agendado])).toEqual(['AGENDADO', 'PRONTO'])
  })

  it('quanto mais longe a data de entrega, mais no topo', () => {
    const amanha = pedido('AMANHA', '2026-12-30T16:00:00Z', '2026-12-31T15:00:00Z')
    const semana = pedido('SEMANA', '2026-12-30T14:00:00Z', '2027-01-06T15:00:00Z')

    expect(codigos([amanha, semana])).toEqual(['SEMANA', 'AMANHA'])
  })

  it('finalizados ficam abaixo dos que ainda serão entregues', () => {
    const finalizado = pedido('FINAL', '2026-12-30T17:00:00Z', null, 'FINALIZADO')
    const pendente = pedido('PENDENTE', '2026-12-30T10:00:00Z')

    expect(codigos([finalizado, pendente])).toEqual(['PENDENTE', 'FINAL'])
  })
})
