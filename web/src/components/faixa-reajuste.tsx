import { Tag } from 'lucide-react'
import { FaixaAviso } from '@/components/faixa-aviso'
import { formatarDiaMes } from '@/lib/funcionamento'

/** Aviso de reajuste programado; `aPartirDe` é o primeiro dia (AAAA-MM-DD) dos preços novos. */
export function FaixaReajuste({ aPartirDe }: { aPartirDe: string }) {
  const texto = `Reajuste de valores! Preços novos para pedidos agendados a partir de ${formatarDiaMes(aPartirDe)}`

  return <FaixaAviso tipo="reajuste" rotulo="Aviso de reajuste de valores" texto={texto} Icone={Tag} />
}
