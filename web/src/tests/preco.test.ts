import { describe, expect, it } from 'vitest'
import { calcularDesconto, calcularPreco, quantidadeValida, valoresNaData, tabelaDoPedido } from '@/lib/preco'
import type { TaxasEntrega, Valores } from '@/types/types'

// Mesmos valores e exemplos do api/APP.md.
const valores: Valores = {
  faixas: [
    { quantidade: 10, valor: '13.00' },
    { quantidade: 20, valor: '20.00' },
    { quantidade: 30, valor: '29.00' },
    { quantidade: 40, valor: '35.00' },
    { quantidade: 50, valor: '39.00' },
    { quantidade: 60, valor: '44.00' },
    { quantidade: 70, valor: '49.00' },
    { quantidade: 80, valor: '55.00' },
    { quantidade: 90, valor: '59.00' },
    { quantidade: 100, valor: '64.00' },
  ],
  acimaDe: { quantidade: 100, valorPorUnidade: '0.64' },
  quantidadeMinima: 10,
  quantidadeMaxima: 1000,
  passo: 10,
}
const taxas: TaxasEntrega = { taxaAte49: '7.00', taxaDe50a199: '5.00', entregaGratisAPartirDe: 200 }

describe('calcularPreco (prévia do pedido)', () => {
  it('10 unidades: retirada R$ 13,00 e entrega R$ 20,00', () => {
    expect(calcularPreco(10, 'RETIRADA', valores, taxas).total).toBe(13)
    expect(calcularPreco(10, 'ENTREGA', valores, taxas)).toEqual({ subtotal: 13, taxa: 7, total: 20 })
  })

  it('50 unidades com entrega usa a taxa da faixa de 50 a 199 (R$ 44,00)', () => {
    expect(calcularPreco(50, 'ENTREGA', valores, taxas)).toEqual({ subtotal: 39, taxa: 5, total: 44 })
  })

  it('acima de 100 unidades cobra por unidade (110 retirada = R$ 70,40; 190 entrega = R$ 126,60)', () => {
    expect(calcularPreco(110, 'RETIRADA', valores, taxas).total).toBe(70.4)
    expect(calcularPreco(190, 'ENTREGA', valores, taxas).total).toBe(126.6)
  })

  it('entrega é grátis a partir de 200 unidades (R$ 128,00)', () => {
    expect(calcularPreco(200, 'ENTREGA', valores, taxas)).toEqual({ subtotal: 128, taxa: 0, total: 128 })
  })
})

describe('quantidadeValida', () => {
  it('aceita só múltiplos de 10 entre 10 e 1000', () => {
    expect(quantidadeValida(10, valores)).toBe(true)
    expect(quantidadeValida(1000, valores)).toBe(true)
    for (const invalida of [0, 5, 15, 10.5, 1010, NaN]) expect(quantidadeValida(invalida, valores)).toBe(false)
  })
})

describe('valoresNaData', () => {
  const programado: Valores = {
    ...valores,
    programados: [{ aPartirDe: '2027-01-01', faixas: [{ quantidade: 10, valor: '15.00' }], valorPorUnidade: '0.70' }],
  }

  it('usa o reajuste só a partir da data', () => {
    expect(calcularPreco(10, 'RETIRADA', valoresNaData(programado, '2026-12-31'), taxas).total).toBe(13)
    expect(calcularPreco(10, 'RETIRADA', valoresNaData(programado, '2027-01-01'), taxas).total).toBe(15)
    expect(calcularPreco(110, 'RETIRADA', valoresNaData(programado, '2027-01-02'), taxas).total).toBe(77)
  })
})

describe('calcularDesconto', () => {
  it('percentual e valor fixo, sem passar da base', () => {
    expect(calcularDesconto(44, { codigo: 'A', tipoDesconto: 'PERCENTUAL', valor: '10.00', descontoMaximo: null })).toBe(4.4)
    expect(calcularDesconto(44, { codigo: 'B', tipoDesconto: 'VALOR', valor: '5.00', descontoMaximo: null })).toBe(5)
    expect(calcularDesconto(13, { codigo: 'C', tipoDesconto: 'VALOR', valor: '50.00', descontoMaximo: null })).toBe(13)
  })
  it('limita o percentual ao desconto máximo', () => {
    const cupom = { codigo: 'D', tipoDesconto: 'PERCENTUAL', valor: '10.00', descontoMaximo: '20.00' } as const
    expect(calcularDesconto(69, cupom)).toBe(6.9)
    expect(calcularDesconto(300, cupom)).toBe(20)
  })
})

describe('tabelaDoPedido', () => {
  const comCongelado: Valores = {
    ...valores,
    congelado: { faixas: [{ quantidade: 10, valor: '9.00' }], valorPorUnidade: '0.40' },
  }

  it('o congelado usa a própria tabela; o frito segue a normal', () => {
    expect(calcularPreco(10, 'RETIRADA', tabelaDoPedido(comCongelado, 'CONGELADO', '2027-01-01'), taxas).total).toBe(9)
    expect(calcularPreco(10, 'RETIRADA', tabelaDoPedido(comCongelado, 'FRITO', '2027-01-01'), taxas).total).toBe(13)
  })
})
