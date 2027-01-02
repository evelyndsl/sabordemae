import { AvisoReajuste } from '@/components/aviso-reajuste'
import type { TipoPreparo, Valores } from '@/types/types'

interface PreparoProps {
  valores: Valores
  preparo: TipoPreparo | null
  setPreparo: (preparo: TipoPreparo) => void
  /** Erro vindo da validação do formulário. */
  erro?: string
}

const OPCOES: { valor: TipoPreparo; titulo: string; descricao: string }[] = [
  { valor: 'FRITO', titulo: 'Frito', descricao: 'Vai frito, pronto para comer.' },
  { valor: 'CONGELADO', titulo: 'Congelado', descricao: 'Vai congelado, para você preparar em casa.' },
]

/** Passo 1 quando a loja vende congelado (o preço é outro). */
const Preparo = ({ valores, preparo, setPreparo, erro }: PreparoProps) => (
  <section className="section">
    <h2 className="section__title">
      <span className="section__step">1</span> Frito ou congelado?
    </h2>
    <p className="section__hint">O valor muda conforme a sua escolha.</p>
    <AvisoReajuste valores={valores} />
    <div className="option-grid option-grid--2">
      {OPCOES.map((o) => (
        <button
          key={o.valor}
          type="button"
          className="option"
          aria-pressed={preparo === o.valor}
          onClick={() => setPreparo(o.valor)}
        >
          <span className="option__title">{o.titulo}</span>
          <span className="option__desc">{o.descricao}</span>
        </button>
      ))}
    </div>
    {erro && <p className="field__error mt-2">{erro}</p>}
  </section>
)

export default Preparo
