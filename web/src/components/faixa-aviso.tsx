import type { LucideIcon } from 'lucide-react'

// Repetições do texto em cada grupo: o suficiente para encher telas largas.
const REPETICOES = 6

/**
 * Faixa de aviso rolando na horizontal. São dois grupos iguais, um atrás do outro, para a rolagem não ter
 * emenda. Deve ficar dentro de um `.faixas`. Estilo em styles/components/faixa-aviso.css.
 */
export function FaixaAviso({
  tipo,
  rotulo,
  texto,
  Icone,
}: {
  tipo: 'ferias' | 'reajuste'
  rotulo: string
  texto: string
  Icone: LucideIcon
}) {
  return (
    <aside className="faixa-aviso" data-tipo={tipo} aria-label={rotulo}>
      {/* Leitores de tela recebem o aviso uma vez só; a rolagem é apenas visual. */}
      <p className="sr-only">{texto}</p>
      {[0, 1].map((grupo) => (
        <div key={grupo} className="faixa-aviso__grupo" aria-hidden="true">
          {Array.from({ length: REPETICOES }, (_, i) => (
            <span key={i} className="faixa-aviso__item">
              <Icone className="size-4 shrink-0" />
              {texto}
            </span>
          ))}
        </div>
      ))}
    </aside>
  )
}
