import { formatarDiaMes } from '@/lib/funcionamento'
import type { Valores } from '@/types/types'

/** Aviso dentro do formulário: reajuste que vai acontecer ou que aconteceu há pouco. */
export function AvisoReajuste({ valores }: { valores: Valores }) {
  const proximo = valores.programados?.[0]
  const recente = valores.reajusteRecente
  if (!proximo && !recente) return null

  // O reajuste programado é só do frito.
  const dos = valores.congelado ? ' dos salgados fritos' : ''

  return (
    <p className="alert alert--info mb-3">
      <strong>Reajuste de valores:</strong>{' '}
      {proximo
        ? `para pedidos${dos} a partir de ${formatarDiaMes(proximo.aPartirDe)}, incluindo pedidos agendados a partir dessa data, o valor novo será mostrado no resumo do pedido assim que você escolher a data.`
        : `nossos preços${dos} mudaram em ${formatarDiaMes(recente!.desde)}. Os valores mostrados aqui já são os novos.`}
    </p>
  )
}
