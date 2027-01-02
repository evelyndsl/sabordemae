import { Tag } from 'lucide-react'
import { FaixaAviso } from '@/components/faixa-aviso'
import { formatarDiaMes } from '@/lib/funcionamento'

/** Faixa do topo: reajuste programado (`aPartirDe`) ou que já aconteceu (`desde`). Datas AAAA-MM-DD. */
export function FaixaReajuste({ aPartirDe, desde }: { aPartirDe?: string; desde?: string }) {
  const texto = aPartirDe
    ? `Reajuste de valores! Preços novos para pedidos agendados a partir de ${formatarDiaMes(aPartirDe)}`
    : `Reajuste de valores! Nossos preços mudaram em ${formatarDiaMes(desde!)}`

  return <FaixaAviso tipo="reajuste" rotulo="Aviso de reajuste de valores" texto={texto} Icone={Tag} />
}
