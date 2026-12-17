import { describe, expect, it } from 'vitest'
import { dentroDoHorario, diaEmBrasilia, janelaDeNovosPedidos, erroDeAgendamento, menorHorarioDeEntrega, minutosEmBrasilia } from '@/lib/funcionamento'
import type { Funcionamento } from '@/types/types'

const base: Funcionamento = {
  horarioAbertura: '08:00',
  horarioFechamento: '18:00',
  diasAtendimento: [0, 1, 2, 3, 4, 5, 6],
  enderecoRetirada: null,
  estabelecimentoFechado: false,
  aberto: true,
  motivoFechado: null,
  entregaHoje: true,
  pausaEntrega: null,
  entregaImediata: true,
  ferias: null,
}

// Brasília é UTC-3 o ano todo.
const em = (iso: string) => new Date(`${iso}-03:00`)

describe('funcionamento (cliente)', () => {
  it('lê hora e dia no horário de Brasília, não no do navegador', () => {
    expect(minutosEmBrasilia(new Date('2026-11-03T15:30:00Z'))).toBe(12 * 60 + 30)
    expect(diaEmBrasilia(new Date('2026-11-04T01:00:00Z'))).toBe('2026-11-03')
  })

  it('abertura inclusiva e fechamento exclusivo', () => {
    expect(dentroDoHorario(base, em('2026-11-03T07:59:00'))).toBe(false)
    expect(dentroDoHorario(base, em('2026-11-03T08:00:00'))).toBe(true)
    expect(dentroDoHorario(base, em('2026-11-03T18:00:00'))).toBe(false)
  })

  it('sem horário definido nunca restringe; atendimento pode passar da meia-noite', () => {
    expect(dentroDoHorario({ horarioAbertura: null, horarioFechamento: null }, em('2026-11-03T03:00:00'))).toBe(true)
    const noite = { horarioAbertura: '18:00', horarioFechamento: '02:00' }
    expect(dentroDoHorario(noite, em('2026-11-03T23:00:00'))).toBe(true)
    expect(dentroDoHorario(noite, em('2026-11-03T12:00:00'))).toBe(false)
  })

  it('avisa quando o horário agendado está fora do atendimento', () => {
    const agora = em('2026-11-03T12:00:00')
    expect(erroDeAgendamento(base, 'RETIRADA', em('2026-11-04T19:00:00'), agora)).toMatch(/dentro do atendimento \(das 8h às 18h\)/)
    expect(erroDeAgendamento(base, 'RETIRADA', em('2026-11-04T10:00:00'), agora)).toBeUndefined()
  })

  it('sem entrega hoje: recusa entrega agendada para hoje, aceita outro dia e retirada', () => {
    const semEntrega = { ...base, entregaHoje: false, pausaEntrega: { de: null, ate: null } }
    const agora = em('2026-11-03T12:00:00')
    expect(erroDeAgendamento(semEntrega, 'ENTREGA', em('2026-11-03T16:00:00'), agora)).toMatch(/Hoje não estamos fazendo entregas/)
    expect(erroDeAgendamento(semEntrega, 'ENTREGA', em('2026-11-04T10:00:00'), agora)).toBeUndefined()
    expect(erroDeAgendamento(semEntrega, 'RETIRADA', em('2026-11-03T16:00:00'), agora)).toBeUndefined()
  })
})

describe('pausa de entrega (cliente)', () => {
  const agora = em('2026-11-03T10:00:00')
  const ate15 = { ...base, entregaHoje: false, pausaEntrega: { de: null, ate: '15:00' } }

  it('recusa só a entrega agendada dentro da pausa (fim exclusivo)', () => {
    expect(erroDeAgendamento(ate15, 'ENTREGA', em('2026-11-03T14:59:00'), agora)).toMatch(/a partir das 15h/)
    expect(erroDeAgendamento(ate15, 'ENTREGA', em('2026-11-03T15:00:00'), agora)).toBeUndefined()
    expect(erroDeAgendamento(ate15, 'RETIRADA', em('2026-11-03T11:00:00'), agora)).toBeUndefined()
    expect(erroDeAgendamento(ate15, 'ENTREGA', em('2026-11-04T09:00:00'), agora)).toBeUndefined()
  })

  it('menor horário do agendamento: fim da pausa, amanhã ou agora', () => {
    expect(menorHorarioDeEntrega(ate15.pausaEntrega, agora)).toEqual(em('2026-11-03T15:00:00'))
    expect(menorHorarioDeEntrega({ de: null, ate: null }, agora)).toEqual(em('2026-11-04T00:00:00'))
    expect(menorHorarioDeEntrega({ de: '16:00', ate: null }, agora)).toEqual(agora)
  })

})

describe('férias (cliente)', () => {
  const deFerias = { ...base, ferias: { inicio: '2026-12-20', fim: '2027-01-05' } }
  const agora = em('2026-12-10T12:00:00')

  it('recusa agendamento do primeiro ao último dia, inclusive', () => {
    expect(erroDeAgendamento(deFerias, 'RETIRADA', em('2026-12-19T10:00:00'), agora)).toBeUndefined()
    expect(erroDeAgendamento(deFerias, 'RETIRADA', em('2026-12-20T10:00:00'), agora)).toMatch(/de 20\/12 até 05\/01/)
    expect(erroDeAgendamento(deFerias, 'ENTREGA', em('2027-01-05T10:00:00'), agora)).toMatch(/fora desse período/)
    expect(erroDeAgendamento(deFerias, 'RETIRADA', em('2027-01-06T10:00:00'), agora)).toBeUndefined()
  })

})

describe('dias de atendimento (cliente)', () => {
  const segASex = { ...base, diasAtendimento: [1, 2, 3, 4, 5] }

  it('dia desmarcado fecha o dia todo', () => {
    expect(dentroDoHorario(segASex, em('2026-11-03T12:00:00'))).toBe(true) // terça
    expect(dentroDoHorario(segASex, em('2026-11-07T12:00:00'))).toBe(false) // sábado
  })

  it('madrugada de um atendimento noturno pertence ao dia em que começou', () => {
    const noite = { horarioAbertura: '18:00', horarioFechamento: '02:00', diasAtendimento: [5] }
    expect(dentroDoHorario(noite, em('2026-11-07T01:00:00'))).toBe(true) // sábado 1h = turno de sexta
    expect(dentroDoHorario(noite, em('2026-11-06T01:00:00'))).toBe(false)
  })

})

describe('janela de novos pedidos (painel admin)', () => {
  const loja = { ...base, horarioAbertura: '08:00', horarioFechamento: '21:30' }

  it('consulta de 15 min antes de abrir até 75 min depois de fechar', () => {
    expect(janelaDeNovosPedidos(loja, em('2026-11-03T07:44:00'))).toBe(false)
    expect(janelaDeNovosPedidos(loja, em('2026-11-03T07:45:00'))).toBe(true)
    expect(janelaDeNovosPedidos(loja, em('2026-11-03T22:44:00'))).toBe(true)
    expect(janelaDeNovosPedidos(loja, em('2026-11-03T22:45:00'))).toBe(false)
    expect(janelaDeNovosPedidos(loja, em('2026-11-04T03:00:00'))).toBe(false)
  })

  it('não consulta nas férias nem em dia sem atendimento', () => {
    const ferias = { ...loja, ferias: { inicio: '2026-12-17', fim: '2026-12-28' } }
    expect(janelaDeNovosPedidos(ferias, em('2026-12-20T12:00:00'))).toBe(false)
    expect(janelaDeNovosPedidos(ferias, em('2026-12-29T12:00:00'))).toBe(true)
    // 2026-11-08 é domingo
    expect(janelaDeNovosPedidos({ ...loja, diasAtendimento: [1, 2, 3, 4, 5, 6] }, em('2026-11-08T12:00:00'))).toBe(false)
  })

  it('a folga pode passar da meia-noite e conta para o dia que abriu', () => {
    const noite = { ...base, horarioAbertura: '18:00', horarioFechamento: '23:30', diasAtendimento: [2] } // só terça
    expect(janelaDeNovosPedidos(noite, em('2026-11-04T00:30:00'))).toBe(true) // madrugada de quarta = turno de terça
    expect(janelaDeNovosPedidos(noite, em('2026-11-04T00:50:00'))).toBe(false)
  })

  it('sem horário definido segue só os dias', () => {
    expect(janelaDeNovosPedidos({ ...base, horarioAbertura: null, horarioFechamento: null }, em('2026-11-04T03:00:00'))).toBe(true)
  })
})
