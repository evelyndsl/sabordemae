import {
  formatDateTime,
  formatPrice,
  paymentLabels,
  textoEndereco,
} from "@/lib/format";
import type { Pedido } from "@/types/types";

export const URL_ACOMPANHAMENTO = "sabordemae.app.br/pedido";

// "R$ 104,00" (com espaço inseparável do Intl) vira "R$104,00", como nas mensagens do estabelecimento.
const reais = (valor: string | number) =>
  formatPrice(valor).replace(/R\$\s/, "R$");

// Título numa linha e cada item na linha de baixo.
const lista = (titulo: string, itens: string[]) =>
  [`${titulo}:`, ...itens].join("\n");

/**
 * Mensagem que o cliente envia ao estabelecimento para acompanhar o pedido pelo WhatsApp.
 * `enderecoRetirada`: usado em pedidos de retirada antigos, que não guardaram o endereço.
 */
export function mensagemAcompanharPedido(
  p: Pedido,
  enderecoRetirada?: string | null,
): string {
  const misto =
    p.itens.length === 0 ||
    (p.itens.length === 1 && p.itens[0].sabor.trim().toLowerCase() === "misto");

  const bloco1 = [`SABOR DE MÃE`, `Código do pedido: ${p.codigo}`];

  const bloco2 = [
    `Cliente: ${p.nomeCliente}`,
    `Quantidade: ${p.quantidadeTotal} unidades${p.preparo === "CONGELADO" ? " (congelados)" : ""}`,
    misto
      ? "Sabores: Misto"
      : lista(
          "Sabores",
          p.itens.map((i) =>
            i.quantidade === null
              ? `- ${i.sabor}`
              : `- ${i.quantidade}x ${i.sabor}`,
          ),
        ),
    ...(p.bebidas.length > 0
      ? [
          lista(
            "Bebidas",
            p.bebidas.map((b) => `- ${b.quantidade}x ${b.nome}`),
          ),
        ]
      : []),
  ];

  const local =
    p.tipoEntrega === "ENTREGA"
      ? `Endereço:\n- ${textoEndereco(p)}${p.pontoReferencia ? `\n- Ref: ${p.pontoReferencia}` : ""}`
      : `Retirada:\n- ${p.enderecoRetirada ?? enderecoRetirada ?? "Retirada no local"}`;

  const pagamento = [
    reais(p.total),
    paymentLabels[p.formaPagamento] +
      (p.troco?.precisa && p.troco.para
        ? ` (troco para ${reais(p.troco.para)})`
        : ""),
  ].join(" - ");

  const bloco3 = [
    local,
    ...(p.horarioAgendado
      ? [`Agendado para: ${formatDateTime(p.horarioAgendado)}`]
      : []),
    ...(parseFloat(p.taxaEntrega) > 0
      ? [`Taxa de entrega: ${reais(p.taxaEntrega)}`]
      : []),
    `Valor: ${pagamento}`,
  ];

  const bloco4 = [
    "Acompanhe seu pedido no link abaixo:",
    `${URL_ACOMPANHAMENTO}/${p.codigo}`,
  ];

  return [bloco1, bloco2, bloco3, bloco4].map((b) => b.join("\n")).join("\n\n");
}
