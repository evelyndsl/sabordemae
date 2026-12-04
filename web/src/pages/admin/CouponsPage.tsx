import { useState } from 'react'
import { CalendarDays, Check, Plus, TicketPercent, Trash2, X } from 'lucide-react'
import { ErrorState, LoadingState } from '@/components/state-views'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useFetch } from '@/hooks/use-fetch'
import { api } from '@/lib/api'
import { hasMaxTwoDecimals, parseMoney, situacaoCupom, textoCupom, textoValidadeCupom, todayISO } from '@/lib/format'
import type { CupomAdmin, TipoCupom, TipoDesconto } from '@/types/types'

const tipos: [TipoCupom, string][] = [
  ['UNICO', 'Uso único'],
  ['PERIODO', 'Por período'],
  ['EXCLUSIVO', 'Uso exclusivo'],
]
const explicacaoTipo: Record<TipoCupom, string> = {
  UNICO: 'Vale para um único pedido, de qualquer cliente.',
  PERIODO: 'Vale entre as datas escolhidas, com um uso por cliente (telefone).',
  EXCLUSIVO: 'Para presentear um cliente: vale para um único pedido e é desativado assim que for usado, sem poder ser reativado.',
}
const descontos: [TipoDesconto, string][] = [
  ['PERCENTUAL', 'Percentual (%)'],
  ['VALOR', 'Valor (R$)'],
]

function Opcoes<T extends string>({ titulo, opcoes, valor, onChange }: {
  titulo: string
  opcoes: [T, string][]
  valor: T
  onChange: (v: T) => void
}) {
  return (
    <fieldset className="field">
      <legend className="coupon-form__legend">{titulo}</legend>
      <div className="flex flex-wrap gap-2">
        {opcoes.map(([v, rotulo]) => (
          <button key={v} type="button" className="chip" aria-pressed={valor === v} onClick={() => onChange(v)}>
            {rotulo}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function CouponForm({ onSaved, onCancel }: { onSaved: (cupom: CupomAdmin) => void; onCancel: () => void }) {
  const [codigo, setCodigo] = useState('')
  const [tipo, setTipo] = useState<TipoCupom>('UNICO')
  const [tipoDesconto, setTipoDesconto] = useState<TipoDesconto>('PERCENTUAL')
  const [valorTexto, setValorTexto] = useState('')
  const [maximoTexto, setMaximoTexto] = useState('')
  const [inicio, setInicio] = useState(todayISO())
  const [fim, setFim] = useState('')
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  const percentual = tipoDesconto === 'PERCENTUAL'
  const maximoOpcional = tipo === 'EXCLUSIVO'

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const valor = parseMoney(valorTexto)
    if (!/^[A-Z0-9_-]{3,30}$/.test(codigo)) return setErro('O código precisa ter de 3 a 30 caracteres: letras sem acento, números, "-" ou "_".')
    if (valor === null || valor <= 0) return setErro('Informe o valor do desconto.')
    if (!hasMaxTwoDecimals(valor)) return setErro('Use no máximo 2 casas decimais no desconto.')
    if (percentual && valor > 100) return setErro('O percentual deve ser de no máximo 100.')
    const maximo = percentual && maximoTexto.trim() ? parseMoney(maximoTexto) : undefined
    if (percentual) {
      if (maximo === undefined && !maximoOpcional) return setErro('Informe o desconto máximo em reais.')
      if (maximo !== undefined && (maximo === null || maximo <= 0)) return setErro('O desconto máximo deve ser maior que zero.')
      if (maximo != null && !hasMaxTwoDecimals(maximo)) return setErro('Use no máximo 2 casas decimais no desconto máximo.')
    }
    if (tipo === 'PERIODO') {
      if (!inicio || !fim) return setErro('Informe o primeiro e o último dia de validade.')
      if (fim < inicio) return setErro('O último dia não pode ser antes do primeiro.')
      if (fim < todayISO()) return setErro('O último dia de validade já passou.')
    }

    setSaving(true)
    setErro('')
    try {
      onSaved(await api.criarCupom({ codigo, tipo, tipoDesconto, valor, ...(maximo != null && { descontoMaximo: maximo }), ...(tipo === 'PERIODO' && { inicio, fim }) }))
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar o cupom.')
      setSaving(false)
    }
  }

  const limparErro = <T,>(set: (v: T) => void) => (v: T) => { set(v); setErro('') }

  return (
    <form onSubmit={submit} className="coupon-form" noValidate>
      <div className="field">
        <Label htmlFor="cupom-codigo">Código</Label>
        <Input id="cupom-codigo" value={codigo} maxLength={30} placeholder="Ex.: BEMVINDO10" autoComplete="off" autoFocus onChange={(e) => limparErro(setCodigo)(e.target.value.toUpperCase().replace(/\s/g, ''))} />
      </div>

      <Opcoes titulo="Tipo de cupom" opcoes={tipos} valor={tipo} onChange={limparErro(setTipo)} />
      <p className="field__hint">
        {explicacaoTipo[tipo]}
      </p>

      {tipo === 'PERIODO' && (
        <div className="field-pair">
          <div className="field">
            <Label htmlFor="cupom-inicio">De</Label>
            <Input id="cupom-inicio" type="date" value={inicio} onChange={(e) => limparErro(setInicio)(e.target.value)} />
          </div>
          <div className="field">
            <Label htmlFor="cupom-fim">Até (inclusive)</Label>
            <Input id="cupom-fim" type="date" value={fim} min={inicio || undefined} onChange={(e) => limparErro(setFim)(e.target.value)} />
          </div>
        </div>
      )}

      <Opcoes titulo="Tipo de desconto" opcoes={descontos} valor={tipoDesconto} onChange={limparErro(setTipoDesconto)} />
      <div className="field">
        <Label htmlFor="cupom-valor">{percentual ? 'Desconto (%)' : 'Desconto (R$)'}</Label>
        <Input id="cupom-valor" value={valorTexto} inputMode="decimal" placeholder={percentual ? '10' : '5,00'} onChange={(e) => limparErro(setValorTexto)(e.target.value)} />
        <p className="field__hint">Aplicado sobre salgados e bebidas; a taxa de entrega não tem desconto.</p>
      </div>

      {percentual && (
        <div className="field">
          <Label htmlFor="cupom-maximo">Desconto máximo (R$){maximoOpcional && ' (opcional)'}</Label>
          <Input id="cupom-maximo" value={maximoTexto} inputMode="decimal" placeholder="20,00" onChange={(e) => limparErro(setMaximoTexto)(e.target.value)} />
          <p className="field__hint">Limite em reais: o percentual nunca desconta mais do que isto, por maior que seja o pedido.</p>
        </div>
      )}

      <div className="form-actions">
        <Button type="submit" disabled={saving}><Check /> {saving ? 'Salvando...' : 'Cadastrar cupom'}</Button>
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}><X /> Cancelar</Button>
      </div>
      {erro && <p role="alert" className="alert alert--error">{erro}</p>}
    </form>
  )
}

// Cupons por período: o último dia sempre pode mudar; o primeiro, só se o cupom nunca foi usado.
function DatesForm({ cupom, onSaved, onCancel }: { cupom: CupomAdmin; onSaved: (c: CupomAdmin) => void; onCancel: () => void }) {
  const [inicio, setInicio] = useState(cupom.inicio ?? '')
  const [fim, setFim] = useState(cupom.fim ?? '')
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')
  const usado = cupom.usos > 0
  const id = `cupom-${cupom.id}`

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!inicio || !fim) return setErro('Informe o primeiro e o último dia de validade.')
    if (fim < inicio) return setErro('O último dia não pode ser antes do primeiro.')
    if (fim !== cupom.fim && fim < todayISO()) return setErro('O último dia de validade já passou.')
    if (inicio === cupom.inicio && fim === cupom.fim) return onCancel()

    setSaving(true)
    setErro('')
    try {
      onSaved(await api.atualizarCupom(cupom.id, { ...(!usado && { inicio }), fim }))
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar as datas.')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="coupon-form" noValidate aria-label={`Datas do cupom ${cupom.codigo}`}>
      <p className="coupon-item__code">{cupom.codigo}</p>
      <div className="field-pair">
        <div className="field">
          <Label htmlFor={`${id}-inicio`}>De</Label>
          <Input id={`${id}-inicio`} type="date" value={inicio} disabled={usado} onChange={(e) => { setInicio(e.target.value); setErro('') }} />
          {usado && <p className="field__hint">O início não muda porque o cupom já foi usado.</p>}
        </div>
        <div className="field">
          <Label htmlFor={`${id}-fim`}>Até (inclusive)</Label>
          <Input id={`${id}-fim`} type="date" value={fim} min={inicio || undefined} onChange={(e) => { setFim(e.target.value); setErro('') }} />
        </div>
      </div>
      <div className="form-actions mt-0">
        <Button type="submit" disabled={saving}><Check /> {saving ? 'Salvando...' : 'Salvar datas'}</Button>
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}><X /> Cancelar</Button>
      </div>
      {erro && <p role="alert" className="alert alert--error">{erro}</p>}
    </form>
  )
}

function CouponRow({ cupom, onChange, onDeleted, onMessage }: {
  cupom: CupomAdmin
  onChange: (c: CupomAdmin) => void
  onDeleted: (id: number) => void
  onMessage: (msg: string) => void
}) {
  const [confirmando, setConfirmando] = useState(false)
  const [editando, setEditando] = useState(false)
  const [busy, setBusy] = useState(false)
  const situacao = situacaoCupom(cupom, todayISO())

  const exclusivoUsado = cupom.tipo === 'EXCLUSIVO' && cupom.usos > 0

  async function agir(acao: () => Promise<void>, falha: string) {
    setBusy(true)
    onMessage('')
    try {
      await acao()
    } catch (err) {
      onMessage(err instanceof Error ? err.message : falha)
    } finally {
      setBusy(false)
    }
  }

  if (editando) {
    return (
      <li className="coupon-item coupon-item--editing">
        <DatesForm cupom={cupom} onCancel={() => setEditando(false)} onSaved={(atualizado) => { onChange(atualizado); setEditando(false) }} />
      </li>
    )
  }

  return (
    <li className="coupon-item" data-active={situacao === 'Ativo' || situacao === 'Agendado'}>
      <TicketPercent className="size-5 shrink-0" />
      <div className="coupon-item__body">
        <p className="coupon-item__code">
          {cupom.codigo}
          <Badge variant={situacao === 'Ativo' ? 'default' : 'secondary'}>{situacao}</Badge>
        </p>
        <p className="coupon-item__text">{textoCupom(cupom)} · {textoValidadeCupom(cupom)}</p>
        <p className="coupon-item__text">{cupom.usos === 0 ? 'Ainda não usado' : cupom.usos === 1 ? 'Usado em 1 pedido' : `Usado em ${cupom.usos} pedidos`}</p>
      </div>
      {confirmando ? (
        <div className="coupon-item__confirm" role="alertdialog" aria-label={`Excluir ${cupom.codigo}`}>
          <p>Excluir este cupom? Não dá para desfazer.</p>
          <div className="coupon-item__actions">
            <Button variant="destructive" size="sm" disabled={busy} onClick={() => agir(async () => { await api.excluirCupom(cupom.id); onDeleted(cupom.id) }, 'Não foi possível excluir o cupom.')}>
              <Trash2 /> {busy ? 'Excluindo...' : 'Sim, excluir'}
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirmando(false)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <div className="coupon-item__actions">
          {cupom.tipo === 'PERIODO' && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => { onMessage(''); setEditando(true) }}><CalendarDays /> Editar datas</Button>
          )}
          {!exclusivoUsado && (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => agir(async () => onChange(await api.atualizarCupom(cupom.id, { ativo: !cupom.ativo })), 'Não foi possível salvar.')}>
              {cupom.ativo ? 'Desativar' : 'Ativar'}
            </Button>
          )}
          {/* Cupom já usado fica no histórico dos pedidos: só dá para desativar. */}
          {cupom.usos === 0 && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmando(true)}><Trash2 /> Excluir</Button>
          )}
        </div>
      )}
    </li>
  )
}

export default function CouponsPage() {
  const cupons = useFetch(api.cuponsAdmin, [])
  const [criando, setCriando] = useState(false)
  const [mensagem, setMensagem] = useState('')
  const lista = cupons.data ?? []

  return (
    <div className="admin-content max-w-3xl">
      <div className="page-head">
        <div>
          <h2 className="page-head__title">Cupons de desconto</h2>
          <p className="page-head__text">
            Crie cupons para os clientes usarem no resumo do pedido. Cupons já usados não podem ser excluídos, apenas desativados. Cupons desativados, expirados ou já gastos são apagados automaticamente depois de 30 dias.
          </p>
        </div>
        {!criando && cupons.data && (
          <Button onClick={() => { setCriando(true); setMensagem('') }}><Plus /> Novo cupom</Button>
        )}
      </div>

      {cupons.loading && !cupons.data ? (
        <LoadingState label="Carregando cupons..." />
      ) : !cupons.data ? (
        <ErrorState error={cupons.error} onRetry={cupons.reload} title="Não conseguimos carregar os cupons" />
      ) : (
        <>
          {criando && (
            <section className="section" aria-label="Novo cupom">
              <h3 className="section__title mb-3">Novo cupom</h3>
              <CouponForm onCancel={() => setCriando(false)} onSaved={(criado) => { cupons.mutate((l) => [criado, ...l]); setCriando(false) }} />
            </section>
          )}

          {mensagem && <p role="alert" className="alert alert--error">{mensagem}</p>}

          {lista.length === 0 ? (
            <p className="coupons-empty">Nenhum cupom cadastrado ainda. Use “Novo cupom” para começar.</p>
          ) : (
            <ul className="coupons">
              {lista.map((c) => (
                <CouponRow
                  key={c.id}
                  cupom={c}
                  onMessage={setMensagem}
                  onChange={(atualizado) => cupons.mutate((l) => l.map((x) => (x.id === atualizado.id ? atualizado : x)))}
                  onDeleted={(id) => cupons.mutate((l) => l.filter((x) => x.id !== id))}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
