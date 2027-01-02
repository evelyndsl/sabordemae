import { useState } from 'react'
import { FormStatus } from '@/components/form-status'
import { ErrorState, LoadingState } from '@/components/state-views'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useFetch } from '@/hooks/use-fetch'
import { useSave } from '@/hooks/use-save'
import { api } from '@/lib/api'
import { formatPrice, hasMaxTwoDecimals, moneyToInput, parseMoney } from '@/lib/format'
import { diaEmBrasilia } from '@/lib/funcionamento'
import { valoresNaData } from '@/lib/preco'
import type { TaxasEntrega, TempoPreparo, Valores } from '@/types/types'

// Valida um valor em reais. `allowZero`: a taxa de entrega pode ser R$ 0,00.
function checkMoney(text: string, allowZero: boolean): string | null {
  const n = parseMoney(text)
  if (n === null) return 'Informe um valor.'
  if (n < 0 || (!allowZero && n === 0)) return allowZero ? 'Não pode ser negativo.' : 'Deve ser maior que zero.'
  if (!hasMaxTwoDecimals(n)) return 'Use no máximo 2 casas decimais.'
  return null
}

function MoneyField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  error?: string | null
  hint?: string
}) {
  return (
    <div className="price-grid__item field">
      <Label htmlFor={id}>{label}</Label>
      <div className="input-prefix">
        <span className="input-prefix__symbol">R$</span>
        <Input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} />
      </div>
      {error ? <p className="field__error">{error}</p> : hint && <p className="field__hint">{hint}</p>}
    </div>
  )
}

type TabelaDigitada = { faixas: { quantidade: number; valor: number }[]; valorUnidadeAcimaDe100: number }

/** Campos das faixas e do preço por unidade, preenchidos com `valores`. */
function TabelaForm({
  id,
  valores,
  botao,
  vazio,
  onSalvar,
  children,
}: {
  id: string
  valores: Valores
  botao: string
  /** Campos em branco (tabela que ainda não existe). */
  vazio?: boolean
  onSalvar: (tabela: TabelaDigitada) => Promise<void>
  children?: React.ReactNode
}) {
  const [faixas, setFaixas] = useState(() => Object.fromEntries(valores.faixas.map((f) => [f.quantidade, vazio ? '' : moneyToInput(f.valor)])))
  const [acima, setAcima] = useState(vazio ? '' : moneyToInput(valores.acimaDe.valorPorUnidade))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useSave()

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {}
    for (const f of valores.faixas) {
      const err = checkMoney(faixas[f.quantidade] ?? '', false)
      if (err) next[`f${f.quantidade}`] = err
    }
    const errAcima = checkMoney(acima, false)
    if (errAcima) next.acima = errAcima
    setErrors(next)
    if (Object.keys(next).length) return save.fail('Corrija os campos destacados.')

    await save.run(() =>
      onSalvar({
        faixas: valores.faixas.map((f) => ({ quantidade: f.quantidade, valor: parseMoney(faixas[f.quantidade])! })),
        valorUnidadeAcimaDe100: parseMoney(acima)!,
      }),
    )
  }

  return (
    <form onSubmit={submit} noValidate>
      {children}
      <div className="price-grid">
        {valores.faixas.map((f) => (
          <MoneyField
            key={f.quantidade}
            id={`${id}-${f.quantidade}`}
            label={`${f.quantidade} unidades`}
            value={faixas[f.quantidade] ?? ''}
            onChange={(v) => { setFaixas((p) => ({ ...p, [f.quantidade]: v })); save.reset() }}
            error={errors[`f${f.quantidade}`]}
          />
        ))}
        <MoneyField
          id={`${id}-acima`}
          label={`Acima de ${valores.acimaDe.quantidade} un. (por unidade)`}
          value={acima}
          onChange={(v) => { setAcima(v); save.reset() }}
          error={errors.acima}
        />
      </div>
      <div className="form-actions">
        <Button type="submit" disabled={save.saving}>{save.saving ? 'Salvando...' : botao}</Button>
        <FormStatus error={save.error} saved={save.saved} />
      </div>
    </form>
  )
}

function ValoresForm({ valores, onSaved }: { valores: Valores; onSaved: (v: Valores) => void }) {
  return (
    <section className="section">
      <h3 className="section__title">Tabela de preços atual</h3>
      <p className="section__hint">Valor total do pedido para cada quantidade. Acima de {valores.acimaDe.quantidade} unidades, cobra-se por unidade.</p>
      <TabelaForm id="faixa" valores={valores} botao="Salvar preços" onSalvar={async (t) => onSaved(await api.salvarValores(t))} />
    </section>
  )
}

const dataBR = (dia: string) => dia.split('-').reverse().join('/')

function ReajusteForm({ valores, onSaved }: { valores: Valores; onSaved: (v: Valores) => void }) {
  const amanha = diaEmBrasilia(new Date(Date.now() + 24 * 3600_000))
  const [data, setData] = useState('')
  // Data já programada: os campos mostram a tabela dela, para editar. Senão, a atual.
  const programados = valores.programados ?? []
  const existente = programados.find((r) => r.aPartirDe === data)
  const cancelar = useSave()

  return (
    <section className="section">
      <h3 className="section__title">Reajuste programado</h3>
      <p className="section__hint">
        Os novos valores valem para pedidos a partir da data escolhida, inclusive os agendados hoje para ela. Até lá, vale a tabela atual.
      </p>

      {programados.map((r) => (
        <div key={r.aPartirDe} className="alert alert--info mb-3 flex flex-wrap items-center justify-between gap-2">
          <span>Novos preços a partir de {dataBR(r.aPartirDe)}</span>
          <span className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setData(r.aPartirDe)}>Editar</Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={cancelar.saving}
              onClick={() => cancelar.run(async () => onSaved(await api.cancelarReajuste(r.aPartirDe)))}
            >
              Cancelar reajuste
            </Button>
          </span>
        </div>
      ))}
      <FormStatus error={cancelar.error} saved={false} />

      <div className="field mb-4">
        <Label htmlFor="reajuste-data">Começa a valer em</Label>
        <Input id="reajuste-data" type="date" min={amanha} value={data} onChange={(e) => setData(e.target.value)} />
      </div>

      {data && (
        <TabelaForm
          key={data}
          id="reajuste"
          valores={valoresNaData(valores, data)}
          botao={existente ? 'Atualizar reajuste' : 'Programar reajuste'}
          onSalvar={async (t) => {
            if (data < amanha) throw new Error('A data do reajuste deve ser a partir de amanhã.')
            onSaved(await api.programarValores({ aPartirDe: data, ...t }))
          }}
        />
      )}
    </section>
  )
}

function CongeladoForm({ valores, onSaved }: { valores: Valores; onSaved: (v: Valores) => void }) {
  const remover = useSave()
  const atual = valores.congelado

  return (
    <section className="section">
      <h3 className="section__title">Preços do salgado congelado</h3>
      <p className="section__hint">
        {atual
          ? 'O congelado está à venda: o cliente escolhe entre frito e congelado no primeiro passo. O reajuste programado não muda estes valores.'
          : 'O congelado ainda não está à venda. Preencha todos os valores e salve para ele aparecer no app.'}
      </p>
      <TabelaForm
        key={atual ? 'com' : 'sem'}
        id="congelado"
        vazio={!atual}
        valores={atual ? { ...valores, faixas: atual.faixas, acimaDe: { ...valores.acimaDe, valorPorUnidade: atual.valorPorUnidade } } : valores}
        botao={atual ? 'Salvar preços do congelado' : 'Começar a vender congelado'}
        onSalvar={async (t) => onSaved(await api.salvarValoresCongelado(t))}
      />
      {atual && (
        <div className="form-actions">
          <Button
            type="button"
            variant="outline"
            disabled={remover.saving}
            onClick={() => remover.run(async () => onSaved(await api.removerValoresCongelado()))}
          >
            Parar de vender congelado
          </Button>
          <FormStatus error={remover.error} saved={false} />
        </div>
      )}
    </section>
  )
}

function AvisoReajusteForm({ valores, onSaved }: { valores: Valores; onSaved: (v: Valores) => void }) {
  const save = useSave()
  const recente = valores.reajusteRecente

  return (
    <section className="section">
      <h3 className="section__title">Aviso de reajuste</h3>
      <p className="section__hint">
        {recente
          ? `Os clientes estão vendo o aviso de que os preços mudaram em ${dataBR(recente.desde)}. Ele sai sozinho depois de ${dataBR(recente.ate)}.`
          : 'Quando um reajuste programado começa a valer, o app avisa os clientes por 30 dias. Se você mudou os preços direto na tabela, ligue o aviso aqui.'}
      </p>
      <div className="form-actions">
        <Button
          type="button"
          variant="outline"
          disabled={save.saving}
          onClick={() => save.run(async () => onSaved(await api.salvarAvisoReajuste(!recente)))}
        >
          {recente ? 'Tirar o aviso' : 'Mostrar o aviso por 30 dias'}
        </Button>
        <FormStatus error={save.error} saved={false} />
      </div>
    </section>
  )
}

function TaxasForm({ taxas, onSaved }: { taxas: TaxasEntrega; onSaved: (t: TaxasEntrega) => void }) {
  const [ate49, setAte49] = useState(moneyToInput(taxas.taxaAte49))
  const [de50, setDe50] = useState(moneyToInput(taxas.taxaDe50a199))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useSave()

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {}
    const e1 = checkMoney(ate49, true)
    const e2 = checkMoney(de50, true)
    if (e1) next.ate49 = e1
    if (e2) next.de50 = e2
    setErrors(next)
    if (Object.keys(next).length) return save.fail('Corrija os campos destacados.')

    await save.run(async () => onSaved(await api.salvarTaxas({ taxaAte49: parseMoney(ate49)!, taxaDe50a199: parseMoney(de50)! })))
  }

  return (
    <form onSubmit={submit} className="section" noValidate>
      <h3 className="section__title">Taxa de entrega</h3>
      <p className="section__hint">
        Entrega grátis a partir de {taxas.entregaGratisAPartirDe} unidades (valor fixo na API). A retirada nunca tem taxa.
      </p>
      <div className="field-pair">
        <MoneyField id="taxa-49" label="Até 49 unidades" value={ate49} onChange={(v) => { setAte49(v); save.reset() }} error={errors.ate49} />
        <MoneyField id="taxa-50" label={`De 50 a ${taxas.entregaGratisAPartirDe - 1} unidades`} value={de50} onChange={(v) => { setDe50(v); save.reset() }} error={errors.de50} />
      </div>
      <div className="form-actions">
        <Button type="submit" disabled={save.saving}>{save.saving ? 'Salvando...' : 'Salvar taxas'}</Button>
        <FormStatus error={save.error} saved={save.saved} />
      </div>
    </form>
  )
}

function TempoForm({ tempo, onSaved }: { tempo: TempoPreparo; onSaved: (t: TempoPreparo) => void }) {
  const [min, setMin] = useState(String(tempo.minimoMin))
  const [max, setMax] = useState(String(tempo.maximoMin))
  const save = useSave()

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const a = Number(min)
    const b = Number(max)
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < 1 || a > 1440 || b > 1440) {
      return save.fail('Use números inteiros de 1 a 1440 minutos.')
    }
    if (b < a) return save.fail('O tempo máximo não pode ser menor que o mínimo.')
    await save.run(async () => onSaved(await api.salvarTempoPreparo({ minimoMin: a, maximoMin: b })))
  }

  return (
    <form onSubmit={submit} className="section" noValidate>
      <h3 className="section__title">Tempo de preparo</h3>
      <p className="section__hint">Mostrado ao cliente como "Preparo em X a Y min".</p>
      <div className="field-pair">
        <div className="field">
          <Label htmlFor="tempo-min">Mínimo (minutos)</Label>
          <Input id="tempo-min" inputMode="numeric" value={min} onChange={(e) => { setMin(e.target.value.replace(/\D/g, '')); save.reset() }} />
        </div>
        <div className="field">
          <Label htmlFor="tempo-max">Máximo (minutos)</Label>
          <Input id="tempo-max" inputMode="numeric" value={max} onChange={(e) => { setMax(e.target.value.replace(/\D/g, '')); save.reset() }} />
        </div>
      </div>
      <div className="form-actions">
        <Button type="submit" disabled={save.saving}>{save.saving ? 'Salvando...' : 'Salvar tempo'}</Button>
        <FormStatus error={save.error} saved={save.saved} />
      </div>
    </form>
  )
}

export default function PricingPage() {
  const dados = useFetch(async () => {
    const [valores, taxas, tempo] = await Promise.all([api.valores(), api.taxas(), api.tempoPreparo()])
    return { valores, taxas, tempo }
  }, [])

  return (
    <div className="admin-content max-w-4xl">
      <div className="page-head">
        <div>
          <h2 className="page-head__title">Preços e entrega</h2>
          <p className="page-head__text">
            O que você salvar aqui vale a partir de agora; para mudar o preço numa data futura, use o reajuste programado. Pedidos já criados mantêm o preço da época.
          </p>
        </div>
      </div>

      {dados.loading && !dados.data ? (
        <LoadingState label="Carregando preços..." />
      ) : !dados.data ? (
        <ErrorState error={dados.error} onRetry={dados.reload} title="Não conseguimos carregar os preços" />
      ) : (
        <>
          <p className="alert alert--info">
            Exemplo: 50 unidades com entrega = {formatPrice(parseFloat(dados.data.valores.faixas.find((f) => f.quantidade === 50)?.valor ?? '0') + parseFloat(dados.data.taxas.taxaDe50a199))}.
          </p>
          <ValoresForm valores={dados.data.valores} onSaved={(valores) => dados.mutate((d) => ({ ...d, valores }))} />
          <ReajusteForm valores={dados.data.valores} onSaved={(valores) => dados.mutate((d) => ({ ...d, valores }))} />
          <AvisoReajusteForm valores={dados.data.valores} onSaved={(valores) => dados.mutate((d) => ({ ...d, valores }))} />
          <CongeladoForm valores={dados.data.valores} onSaved={(valores) => dados.mutate((d) => ({ ...d, valores }))} />
          <TaxasForm taxas={dados.data.taxas} onSaved={(taxas) => dados.mutate((d) => ({ ...d, taxas }))} />
          <TempoForm tempo={dados.data.tempo} onSaved={(tempo) => dados.mutate((d) => ({ ...d, tempo }))} />
        </>
      )}
    </div>
  )
}
