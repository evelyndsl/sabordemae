import type { Cupom, TaxasEntrega, TipoEntrega, TipoPreparo, Valores } from '@/types/types'

// Prévia do preço para o cliente. O valor oficial é sempre calculado pela API ao criar o pedido.

const toCents = (v: string) => Math.round(parseFloat(v) * 100)

/** Tabela que vale no dia (AAAA-MM-DD) para o qual o pedido é: a atual ou a de um reajuste programado. */
export function valoresNaData(valores: Valores, dia: string): Valores {
  const reajuste = valores.programados?.filter((r) => r.aPartirDe <= dia).at(-1)
  if (!reajuste) return valores
  return {
    ...valores,
    faixas: reajuste.faixas,
    acimaDe: { ...valores.acimaDe, valorPorUnidade: reajuste.valorPorUnidade },
  }
}

/** Tabela do pedido: o congelado tem a própria; o frito segue o dia (reajuste programado). */
export function tabelaDoPedido(valores: Valores, preparo: TipoPreparo | null, dia: string): Valores {
  const c = valores.congelado
  if (preparo !== 'CONGELADO' || !c) return valoresNaData(valores, dia)
  return { ...valores, faixas: c.faixas, acimaDe: { ...valores.acimaDe, valorPorUnidade: c.valorPorUnidade } }
}

export function quantidadeValida(qtd: number, valores: Valores) {
  return (
    Number.isInteger(qtd) &&
    qtd >= valores.quantidadeMinima &&
    qtd <= valores.quantidadeMaxima &&
    qtd % valores.passo === 0
  )
}

export function calcularPreco(qtd: number, tipo: TipoEntrega, valores: Valores, taxas: TaxasEntrega) {
  let subtotal: number
  if (qtd > valores.acimaDe.quantidade) {
    subtotal = Math.round(qtd * parseFloat(valores.acimaDe.valorPorUnidade) * 100)
  } else {
    const faixa = valores.faixas.find((f) => f.quantidade === qtd)
    subtotal = faixa ? toCents(faixa.valor) : 0
  }

  let taxa = 0
  if (tipo === 'ENTREGA' && qtd < taxas.entregaGratisAPartirDe) {
    taxa = toCents(qtd >= 50 ? taxas.taxaDe50a199 : taxas.taxaAte49)
  }

  return { subtotal: subtotal / 100, taxa: taxa / 100, total: (subtotal + taxa) / 100 }
}

/** Desconto do cupom, em reais, sobre a base (salgados + bebidas, sem a entrega). Mesma conta da API. */
export function calcularDesconto(base: number, cupom: Cupom) {
  const baseCentavos = Math.round(base * 100)
  const valor = toCents(cupom.valor)
  const desconto = cupom.tipoDesconto === 'PERCENTUAL' ? Math.round((baseCentavos * valor) / 10_000) : valor
  const maximo = cupom.descontoMaximo ? toCents(cupom.descontoMaximo) : baseCentavos
  return Math.min(desconto, baseCentavos, maximo) / 100
}
