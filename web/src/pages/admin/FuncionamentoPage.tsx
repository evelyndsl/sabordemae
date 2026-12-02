import { useState } from 'react'
import { FormStatus } from '@/components/form-status'
import { ErrorState, LoadingState } from '@/components/state-views'
import { Switch } from '@/components/switch'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useFetch } from '@/hooks/use-fetch'
import { useSave } from '@/hooks/use-save'
import { api } from '@/lib/api'
import { NOMES_DOS_DIAS, diaEmBrasilia, minutosEmBrasilia, textoHorario, textoPausa, textoPeriodo } from '@/lib/funcionamento'
import type { Funcionamento, SalvarFeriasBody, SalvarFuncionamentoBody } from '@/types/types'

function situacaoTexto(f: Funcionamento) {
  if (f.motivoFechado === 'FECHADO_MANUAL') return 'Fechado (você marcou "Estabelecimento fechado")'
  if (f.motivoFechado === 'FERIAS') return 'Fechado (período de férias)'
  if (f.motivoFechado === 'FORA_DO_HORARIO') return 'Fechado (fora dos dias e do horário de atendimento)'
  return 'Aberto'
}

// A API recebe sempre o estado completo: cada ação parte do que já está salvo e troca só o que mudou.
function corpoDe(salvo: Funcionamento, mudanca: Partial<SalvarFuncionamentoBody>): SalvarFuncionamentoBody {
  return {
    horarioAbertura: salvo.horarioAbertura,
    horarioFechamento: salvo.horarioFechamento,
    estabelecimentoFechado: salvo.estabelecimentoFechado,
    entregaHoje: salvo.entregaHoje,
    pausaEntrega: salvo.pausaEntrega,
    diasAtendimento: salvo.diasAtendimento,
    ...mudanca,
  }
}

// Horários da pausa de hoje. Campo vazio = desde o começo (ou até o fim) do dia.
function HorariosDaPausa({ salvo, onSaved }: { salvo: Funcionamento; onSaved: (f: Funcionamento) => void }) {
  const [de, setDe] = useState(salvo.pausaEntrega?.de ?? '')
  const [ate, setAte] = useState(salvo.pausaEntrega?.ate ?? '')
  const [erro, setErro] = useState('')
  const save = useSave()

  const preencher = (novoDe: string, novoAte: string) => {
    setDe(novoDe)
    setAte(novoAte)
    save.reset()
    setErro('')
  }

  const salvar = (novoDe: string, novoAte: string) => {
    preencher(novoDe, novoAte)
    return save.run(async () =>
      onSaved(await api.salvarFuncionamento(corpoDe(salvo, { entregaHoje: false, pausaEntrega: { de: novoDe || null, ate: novoAte || null } }))),
    )
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (ate && ate <= (de || '00:00')) return setErro('O fim da pausa deve ser depois do início.')
    const agora = minutosEmBrasilia(new Date())
    const [h, m] = ate.split(':').map(Number)
    if (ate && h * 60 + m <= agora) return setErro('Esse horário de fim já passou.')
    await salvar(de, ate)
  }

  return (
    <form onSubmit={submit} className="pausa-entrega" noValidate>
      <div className="field-pair">
        <div className="field">
          <Label htmlFor="pausa-de">Sem entrega das</Label>
          <Input id="pausa-de" type="time" value={de} onChange={(e) => preencher(e.target.value, ate)} aria-invalid={!!erro} />
        </div>
        <div className="field">
          <Label htmlFor="pausa-ate">Até</Label>
          <Input id="pausa-ate" type="time" value={ate} onChange={(e) => preencher(de, e.target.value)} aria-invalid={!!erro} />
        </div>
      </div>
      <p className="field__hint mt-2">
        Deixe o primeiro campo vazio para pausar desde o começo do dia, e o segundo para pausar até o fim. Ex.: só até = 15:00
        significa que as entregas começam às 15h.
      </p>
      {erro && <p className="field__error mt-2">{erro}</p>}
      <div className="form-actions">
        <Button type="submit" disabled={save.saving}>{save.saving ? 'Salvando...' : 'Salvar pausa'}</Button>
        <Button type="button" variant="ghost" disabled={save.saving} onClick={() => void salvar('', '12:00')}>Só de manhã</Button>
        <Button type="button" variant="ghost" disabled={save.saving} onClick={() => void salvar('', '')}>Dia todo</Button>
        <FormStatus error={save.error} saved={save.saved} />
      </div>
    </form>
  )
}

function Chaves({ salvo, onSaved }: { salvo: Funcionamento; onSaved: (f: Funcionamento) => void }) {
  const save = useSave()

  const alterar = (mudanca: Partial<SalvarFuncionamentoBody>) =>
    save.run(async () => onSaved(await api.salvarFuncionamento(corpoDe(salvo, mudanca))))

  const pausa = salvo.pausaEntrega

  return (
    <section className="section">
      <h3 className="section__title">Chaves do dia a dia</h3>
      <p className="section__hint">Valem na hora, sem precisar salvar.</p>

      <div className="switch-row">
        <div>
          <Label htmlFor="fechado">Estabelecimento fechado</Label>
          <p className="field__hint">
            Ligado, ninguém consegue fazer pedido, nem agendado, mesmo dentro do horário de atendimento. Fica assim até você desligar.
          </p>
        </div>
        <Switch id="fechado" checked={salvo.estabelecimentoFechado} disabled={save.saving} onChange={(v) => alterar({ estabelecimentoFechado: v })} />
      </div>

      <div className="switch-row">
        <div>
          <Label htmlFor="entrega-hoje">Entrega hoje</Label>
          <p className="field__hint">
            Desligue para pausar a entrega hoje, o dia todo ou só num período. O cliente ainda pode agendar fora da pausa. Volta
            a ligar sozinha quando a pausa termina ou no dia seguinte.
          </p>
        </div>
        <Switch id="entrega-hoje" checked={salvo.entregaHoje} disabled={save.saving} onChange={(v) => alterar({ entregaHoje: v, pausaEntrega: null })} />
      </div>
      {pausa && <HorariosDaPausa key={`${pausa.de}-${pausa.ate}`} salvo={salvo} onSaved={onSaved} />}

      <FormStatus error={save.error} saved={save.saved} />
    </section>
  )
}

function Horario({ salvo, onSaved }: { salvo: Funcionamento; onSaved: (f: Funcionamento) => void }) {
  const [abertura, setAbertura] = useState(salvo.horarioAbertura ?? '')
  const [fechamento, setFechamento] = useState(salvo.horarioFechamento ?? '')
  const [dias, setDias] = useState<number[]>(salvo.diasAtendimento)
  const [erro, setErro] = useState('')
  const save = useSave()

  const mudou = () => {
    save.reset()
    setErro('')
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if ((abertura === '') !== (fechamento === '')) return setErro('Informe a abertura e o fechamento, ou deixe os dois vazios.')
    if (abertura !== '' && abertura === fechamento) return setErro('O fechamento deve ser diferente da abertura.')
    if (dias.length === 0) return setErro('Selecione ao menos um dia de atendimento. Para fechar tudo, use "Estabelecimento fechado".')
    setErro('')

    await save.run(async () =>
      onSaved(
        await api.salvarFuncionamento(
          corpoDe(salvo, { horarioAbertura: abertura || null, horarioFechamento: fechamento || null, diasAtendimento: dias }),
        ),
      ),
    )
  }

  return (
    <form onSubmit={submit} className="section" noValidate>
      <h3 className="section__title">Dias e horário de atendimento</h3>
      <p className="section__hint">
        Marque os dias em que você atende. Nos dias desmarcados o estabelecimento fica fechado automaticamente (o cliente só consegue
        agendar para um dia marcado). Os horários valem para os dias marcados, no horário de Brasília. Deixe os dois campos vazios para
        atender o dia todo. Se o fechamento for menor que a abertura (ex.: 18:00 às 02:00), o atendimento passa da meia-noite.
      </p>
      <fieldset className="mb-4">
        <legend className="mb-2 text-sm font-medium">Dias de atendimento</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {NOMES_DOS_DIAS.map((nome, dia) => (
            <label key={dia} className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-current"
                checked={dias.includes(dia)}
                onChange={(e) => {
                  setDias((atual) => (e.target.checked ? [...atual, dia].sort((a, b) => a - b) : atual.filter((d) => d !== dia)))
                  mudou()
                }}
              />
              {nome}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field-pair">
        <div className="field">
          <Label htmlFor="abertura">Abre às</Label>
          <Input id="abertura" type="time" value={abertura} onChange={(e) => { setAbertura(e.target.value); mudou() }} aria-invalid={!!erro} />
        </div>
        <div className="field">
          <Label htmlFor="fechamento">Fecha às</Label>
          <Input id="fechamento" type="time" value={fechamento} onChange={(e) => { setFechamento(e.target.value); mudou() }} aria-invalid={!!erro} />
        </div>
      </div>
      {erro && <p className="field__error mt-2">{erro}</p>}
      <div className="form-actions">
        <Button type="submit" disabled={save.saving}>{save.saving ? 'Salvando...' : 'Salvar dias e horário'}</Button>
        {(abertura !== '' || fechamento !== '') && (
          <Button type="button" variant="ghost" onClick={() => { setAbertura(''); setFechamento(''); mudou() }}>
            Sem horário definido
          </Button>
        )}
        <FormStatus error={save.error} saved={save.saved} />
      </div>
    </form>
  )
}

function PeriodoFerias({ salvo, onSaved }: { salvo: Funcionamento; onSaved: (f: Funcionamento) => void }) {
  const [inicio, setInicio] = useState(salvo.ferias?.inicio ?? '')
  const [fim, setFim] = useState(salvo.ferias?.fim ?? '')
  const [erro, setErro] = useState('')
  const save = useSave()
  const hoje = diaEmBrasilia(new Date())

  const mudou = () => {
    save.reset()
    setErro('')
  }

  const salvar = (body: SalvarFeriasBody) => save.run(async () => onSaved(await api.salvarFerias(body)))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!inicio || !fim) return setErro('Informe o primeiro e o último dia das férias.')
    if (fim < inicio) return setErro('O último dia não pode ser antes do primeiro.')
    if (fim < hoje) return setErro('O último dia das férias não pode estar no passado.')
    setErro('')
    await salvar({ inicio, fim })
  }

  return (
    <form onSubmit={submit} className="section" noValidate>
      <h3 className="section__title">Férias</h3>
      <p className="section__hint">
        Do primeiro ao último dia (inclusive) o estabelecimento fica fechado e ninguém consegue fazer pedido. Antes disso, o cliente
        não consegue agendar para esses dias. Assim que as datas são salvas, a página de pedido mostra uma faixa avisando; passado o
        último dia, tudo volta ao normal sozinho.
      </p>
      <div className="field-pair">
        <div className="field">
          <Label htmlFor="ferias-inicio">Primeiro dia</Label>
          <Input id="ferias-inicio" type="date" value={inicio} onChange={(e) => { setInicio(e.target.value); mudou() }} aria-invalid={!!erro} />
        </div>
        <div className="field">
          <Label htmlFor="ferias-fim">Último dia</Label>
          <Input id="ferias-fim" type="date" min={inicio || hoje} value={fim} onChange={(e) => { setFim(e.target.value); mudou() }} aria-invalid={!!erro} />
        </div>
      </div>
      {erro && <p className="field__error mt-2">{erro}</p>}
      {salvo.ferias && <p className="field__hint mt-2">Férias marcadas {textoPeriodo(salvo.ferias)}.</p>}
      <div className="form-actions">
        <Button type="submit" disabled={save.saving}>{save.saving ? 'Salvando...' : 'Salvar férias'}</Button>
        {salvo.ferias && (
          <Button type="button" variant="ghost" disabled={save.saving} onClick={() => { setErro(''); void salvar({ inicio: null, fim: null }) }}>
            Remover férias
          </Button>
        )}
        <FormStatus error={save.error} saved={save.saved} />
      </div>
    </form>
  )
}

function EnderecoRetirada({ salvo, onSaved }: { salvo: Funcionamento; onSaved: (f: Funcionamento) => void }) {
  const [endereco, setEndereco] = useState(salvo.enderecoRetirada ?? '')
  const save = useSave()

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    await save.run(async () => onSaved(await api.salvarEnderecoRetirada(endereco.trim())))
  }

  return (
    <form onSubmit={submit} className="section" noValidate>
      <h3 className="section__title">Endereço para retirada</h3>
      <p className="section__hint">
        Aparece para o cliente que escolhe retirada, na página de pedido e nos dados do pedido. Deixe vazio para não mostrar.
      </p>
      <div className="field">
        <Label htmlFor="endereco-retirada">Endereço</Label>
        <Input
          id="endereco-retirada"
          value={endereco}
          maxLength={300}
          placeholder="Rua, número, bairro e ponto de referência"
          onChange={(e) => { setEndereco(e.target.value); save.reset() }}
        />
      </div>
      <div className="form-actions">
        <Button type="submit" disabled={save.saving}>{save.saving ? 'Salvando...' : 'Salvar endereço'}</Button>
        <FormStatus error={save.error} saved={save.saved} />
      </div>
    </form>
  )
}

export default function FuncionamentoPage() {
  // Atualiza a cada minuto para o "agora" acompanhar o horário de atendimento.
  const funcionamento = useFetch(api.funcionamento, [], 60_000)
  const dados = funcionamento.data

  return (
    <div className="admin-content max-w-2xl">
      <div className="page-head">
        <div>
          <h2 className="page-head__title">Funcionamento</h2>
          <p className="page-head__text">Dias e horário de atendimento, endereço de retirada, fechamento do estabelecimento, férias e entrega do dia.</p>
        </div>
      </div>

      {funcionamento.loading && !dados ? (
        <LoadingState label="Carregando funcionamento..." />
      ) : !dados ? (
        <ErrorState error={funcionamento.error} onRetry={funcionamento.reload} title="Não conseguimos carregar o funcionamento" />
      ) : (
        <>
          <div className="funcionamento-status" data-aberto={dados.aberto}>
            <p className="funcionamento-status__label">Agora</p>
            <p className="funcionamento-status__valor">{situacaoTexto(dados)}</p>
            <p className="funcionamento-status__detalhe">
              {textoHorario(dados) ? `Atendimento ${textoHorario(dados)}.` : 'Atendimento todos os dias, sem horário definido.'}{' '}
              {dados.pausaEntrega ? textoPausa(dados.pausaEntrega) : 'Entrega ligada hoje.'}
            </p>
          </div>
          <Chaves salvo={dados} onSaved={(f) => funcionamento.mutate(() => f)} />
          <Horario key={`${dados.diasAtendimento.join()}-${dados.horarioAbertura}-${dados.horarioFechamento}`} salvo={dados} onSaved={(f) => funcionamento.mutate(() => f)} />
          <PeriodoFerias key={`${dados.ferias?.inicio}-${dados.ferias?.fim}`} salvo={dados} onSaved={(f) => funcionamento.mutate(() => f)} />
          <EnderecoRetirada salvo={dados} onSaved={(f) => funcionamento.mutate(() => f)} />
        </>
      )}
    </div>
  )
}
