import { TreePalm } from 'lucide-react'
import { FaixaAviso } from '@/components/faixa-aviso'
import { textoPeriodo } from '@/lib/funcionamento'
import type { Ferias } from '@/types/types'

export function FaixaFerias({ ferias, emAndamento }: { ferias: Ferias; emAndamento: boolean }) {
  const texto = `${emAndamento ? 'Estamos de férias! Fechados' : 'Férias à vista! Estaremos fechados'} ${textoPeriodo(ferias)}`

  return <FaixaAviso tipo="ferias" rotulo="Aviso de férias" texto={texto} Icone={TreePalm} />
}
