import { z } from "zod";
import { FormaPagamento, StatusPedido, TipoEntrega, TipoPreparo } from "../generated/prisma/enums.js";
import { codigoCupomSchema } from "./cupons.js";
import { normalizarTelefone, telefoneSchema } from "./telefone.js";
import type { PedidoComItens } from "../services/pedidos.js";
import { PASSO_QUANTIDADE, paraCentavos, QUANTIDADE_MAXIMA, QUANTIDADE_MINIMA } from "../services/preco.js";

export { normalizarTelefone };

export const SABOR_MISTO = "Misto";

// Com quantidade: o cliente definiu quantas unidades de cada sabor.
// Sem quantidade: o cliente só escolheu o sabor e a loja divide as unidades.
const itemSaborSchema = z.object({
  saborId: z.number().int().positive(),
  quantidade: z.number().int().positive().optional(),
});

const itemBebidaSchema = z.object({
  bebidaId: z.number().int().positive(),
  quantidade: z.number().int().min(1).max(50, "Máximo de 50 unidades por bebida."),
});

// Texto aparado; vazio vira undefined. O limite de tamanho tem mensagem própria.
function textoOpcional(max: number) {
  return z
    .string()
    .trim()
    .max(max, `Use no máximo ${max} caracteres.`)
    .transform((v) => (v === "" ? undefined : v))
    .optional();
}

export const criarPedidoSchema = z
  .object({
    nomeCliente: z.string().trim().min(2, "Informe seu nome.").max(120),
    telefone: telefoneSchema,
    quantidade: z
      .number()
      .int()
      .min(QUANTIDADE_MINIMA)
      .max(QUANTIDADE_MAXIMA)
      .multipleOf(PASSO_QUANTIDADE, `A quantidade deve ser múltipla de ${PASSO_QUANTIDADE}.`),
    // Vazio = pedido misto (o cliente não escolheu sabores).
    sabores: z.array(itemSaborSchema).max(50).default([]),
    // Frito ou congelado (o preço muda). Ausente = frito.
    preparo: z.enum(TipoPreparo).default(TipoPreparo.FRITO),
    tipoEntrega: z.enum(TipoEntrega),
    // Entrega: rua/avenida, número e bairro são obrigatórios (validados no superRefine). Vazio = não informado.
    endereco: textoOpcional(300),
    numero: textoOpcional(20),
    bairro: textoOpcional(100),
    // Opcional (só vale na entrega). Texto vazio é tratado como "não informado".
    pontoReferencia: z
      .string()
      .trim()
      .max(200, "O ponto de referência deve ter no máximo 200 caracteres.")
      .transform((v) => (v === "" ? undefined : v))
      .optional(),
    // Recado opcional para a loja. Texto vazio é tratado como "não informado".
    observacao: z
      .string()
      .trim()
      .max(500, "A observação deve ter no máximo 500 caracteres.")
      .transform((v) => (v === "" ? undefined : v))
      .optional(),
    // Entrega ou retirada em data e hora específicas. Ausente = "para quando ficar pronto".
    horarioAgendado: z.iso
      .datetime({ offset: true })
      .transform((v) => new Date(v))
      .optional(),
    // Bebidas escolhidas (ids de GET /bebidas, cada uma com a quantidade). [] = não quer bebida.
    // Obrigatório enquanto houver bebidas à venda (a API confere); sem bebidas à venda, pode ser omitido.
    bebidas: z.array(itemBebidaSchema).max(30).optional(),
    formaPagamento: z.enum(FormaPagamento),
    // Código do cupom de desconto (opcional).
    cupom: codigoCupomSchema.optional(),
    // Só vale com pagamento em dinheiro. trocoPara = valor da nota (em reais), ex.: 100.
    precisaTroco: z.boolean().default(false),
    trocoPara: z.number().positive("Informe um valor de troco válido.").max(100000).optional(),
  })
  .superRefine((pedido, ctx) => {
    if (pedido.formaPagamento === FormaPagamento.DINHEIRO && pedido.precisaTroco && !pedido.trocoPara) {
      ctx.addIssue({ code: "custom", path: ["trocoPara"], message: "Informe para quanto você precisa de troco." });
    }

    if (pedido.tipoEntrega === TipoEntrega.ENTREGA) {
      if (!pedido.endereco || pedido.endereco.length < 5) {
        ctx.addIssue({ code: "custom", path: ["endereco"], message: "Informe o endereço de entrega." });
      }
      if (!pedido.numero) {
        ctx.addIssue({ code: "custom", path: ["numero"], message: "Informe o número da residência." });
      }
      if (!pedido.bairro) {
        ctx.addIssue({ code: "custom", path: ["bairro"], message: "Informe o bairro." });
      }
      // Sem número, só o ponto de referência identifica a casa.
      if (/^s\/?n$/i.test(pedido.numero ?? "") && !pedido.pontoReferencia) {
        ctx.addIssue({
          code: "custom",
          path: ["pontoReferencia"],
          message: "Sem número: informe um ponto de referência para identificar a casa.",
        });
      }
    }

    if (pedido.horarioAgendado && pedido.horarioAgendado.getTime() <= Date.now()) {
      ctx.addIssue({
        code: "custom",
        path: ["horarioAgendado"],
        message: "O horário escolhido deve ser no futuro.",
      });
    }

    if (pedido.bebidas) {
      const ids = pedido.bebidas.map((b) => b.bebidaId);
      if (new Set(ids).size !== ids.length) {
        ctx.addIssue({ code: "custom", path: ["bebidas"], message: "Bebida repetida no pedido." });
      }
    }

    if (pedido.sabores.length > 0) {
      const ids = pedido.sabores.map((s) => s.saborId);
      if (new Set(ids).size !== ids.length) {
        ctx.addIssue({ code: "custom", path: ["sabores"], message: "Sabor repetido no pedido." });
      }

      const comQuantidade = pedido.sabores.filter((s) => s.quantidade !== undefined).length;

      if (comQuantidade > 0 && comQuantidade < pedido.sabores.length) {
        ctx.addIssue({
          code: "custom",
          path: ["sabores"],
          message: "Informe a quantidade de todos os sabores ou de nenhum.",
        });
      } else if (comQuantidade > 0) {
        const soma = pedido.sabores.reduce((acc, s) => acc + (s.quantidade ?? 0), 0);
        if (soma !== pedido.quantidade) {
          ctx.addIssue({
            code: "custom",
            path: ["sabores"],
            message: `A soma dos sabores (${soma}) deve ser igual à quantidade do pedido (${pedido.quantidade}).`,
          });
        }
      }
    }
  });

export type CriarPedidoInput = z.infer<typeof criarPedidoSchema>;

export const pedidoRespostaSchema = z.object({
  codigo: z.string(),
  status: z.enum(StatusPedido),
  nomeCliente: z.string(),
  preparo: z.enum(TipoPreparo),
  tipoEntrega: z.enum(TipoEntrega),
  endereco: z.string().nullable(),
  numero: z.string().nullable(),
  bairro: z.string().nullable(),
  pontoReferencia: z.string().nullable(),
  observacao: z.string().nullable(),
  // Retirada: onde buscar (endereço do estabelecimento na hora do pedido). null se não configurado ou se for entrega.
  enderecoRetirada: z.string().nullable(),
  // Data e hora pedidas pelo cliente; nulo = "para quando ficar pronto".
  horarioAgendado: z.string().nullable(),
  // Só para pedidos sem horário agendado: informado pelo admin quando aprova/inicia o pedido.
  tempoPreparoMin: z.number().nullable(),
  previsaoEm: z.string().nullable(),
  formaPagamento: z.enum(FormaPagamento),
  // Só dinheiro: precisa de troco e para quanto. null nos demais pedidos.
  troco: z.object({ precisa: z.boolean(), para: z.string().nullable() }).nullable(),
  // Só Pix: quando o pagamento deve ser feito. null nos demais pedidos.
  instrucaoPix: z
    .object({
      // true = pagar no ato do pedido; o pedido só começa depois do pagamento e do comprovante.
      imediato: z.boolean(),
      horasAntecedencia: z.number().nullable(),
      pagarAte: z.string().nullable(),
    })
    .nullable(),
  quantidadeTotal: z.number(),
  subtotal: z.string(),
  taxaEntrega: z.string(),
  total: z.string(),
  // Cupom usado (null = nenhum) e o desconto já abatido do total ("0.00" sem cupom).
  cupom: z.string().nullable(),
  desconto: z.string(),
  // Bebidas pedidas (o valor já está no total). Vazio = sem bebida.
  // valorUnitario * quantidade = valor.
  bebidas: z.array(
    z.object({ nome: z.string(), quantidade: z.number(), valorUnitario: z.string(), valor: z.string() }),
  ),
  // Soma das bebidas (já incluída no total).
  totalBebidas: z.string(),
  criadoEm: z.string(),
  // Pedido sem sabores escolhidos aparece como "Misto" (no banco o item fica com saborId nulo).
  // quantidade nula = o cliente só escolheu o sabor (a loja divide as unidades).
  itens: z.array(z.object({ sabor: z.string(), quantidade: z.number().nullable() })),
});

// Visão do admin: inclui os dados de contato do cliente.
export const pedidoAdminRespostaSchema = pedidoRespostaSchema.extend({ telefone: z.string() });

// O telefone fica de fora da visão pública: quem tem o código vê o pedido, mas não o contato.
export function paraResposta(p: PedidoComItens): z.infer<typeof pedidoRespostaSchema> {
  return {
    codigo: p.codigo,
    status: p.status,
    nomeCliente: p.nomeCliente,
    preparo: p.preparo,
    tipoEntrega: p.tipoEntrega,
    endereco: p.endereco,
    numero: p.numero,
    bairro: p.bairro,
    pontoReferencia: p.pontoReferencia,
    observacao: p.observacao,
    enderecoRetirada: p.enderecoRetirada,
    horarioAgendado: p.horarioAgendado?.toISOString() ?? null,
    tempoPreparoMin: p.tempoPreparoMin,
    previsaoEm: p.previsaoEm?.toISOString() ?? null,
    formaPagamento: p.formaPagamento,
    troco:
      p.formaPagamento === FormaPagamento.DINHEIRO
        ? { precisa: p.precisaTroco, para: p.trocoPara?.toFixed(2) ?? null }
        : null,
    instrucaoPix:
      p.formaPagamento === FormaPagamento.PIX
        ? {
            imediato: p.pagarAte === null,
            horasAntecedencia: p.pixAntecedenciaHoras,
            pagarAte: p.pagarAte?.toISOString() ?? null,
          }
        : null,
    quantidadeTotal: p.quantidadeTotal,
    subtotal: p.subtotal.toFixed(2),
    taxaEntrega: p.taxaEntrega.toFixed(2),
    total: p.total.toFixed(2),
    cupom: p.cupomCodigo,
    desconto: p.desconto.toFixed(2),
    bebidas: p.bebidas.map((b) => ({
      nome: b.nome,
      quantidade: b.quantidade,
      valorUnitario: b.valorUnitario.toFixed(2),
      valor: (paraCentavos(b.valorUnitario) * b.quantidade / 100).toFixed(2),
    })),
    totalBebidas: (p.bebidas.reduce((soma, b) => soma + paraCentavos(b.valorUnitario) * b.quantidade, 0) / 100).toFixed(2),
    criadoEm: p.criadoEm.toISOString(),
    itens: p.itens.map((i) => ({ sabor: i.sabor?.nome ?? SABOR_MISTO, quantidade: i.quantidade })),
  };
}

export function paraRespostaAdmin(p: PedidoComItens): z.infer<typeof pedidoAdminRespostaSchema> {
  return { ...paraResposta(p), telefone: p.telefone };
}
