import { FormaPagamento, StatusPedido, TipoCupom, TipoEntrega, TipoPreparo } from "../generated/prisma/enums.js";
import { gerarCodigoPedido } from "../lib/codigo.js";
import { NaoEncontradoError, RegraDeNegocioError, codigoErroPrisma } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import type { CriarPedidoInput } from "../schemas/pedido.js";
import { aplicarReajustesVencidos, obterReajusteDoDia, tabelaCongelado } from "./catalogo.js";
import { calcularDesconto, chaveDeUso, validarCupom } from "./cupons.js";
import { validarPedidoNoFuncionamento } from "./funcionamento.js";
import { calcularPreco, paraCentavos } from "./preco.js";
import { calcularPrazoPix, diaEmBrasilia } from "./prazoPix.js";

export class SaborInvalidoError extends RegraDeNegocioError {}

// Etapas possíveis de cada pedido (agendado ou "assim que ficar pronto"):
// - todos começam em "pedido recebido";
// - pedidos com Pix passam por "aguardando pagamento" e "pagamento aprovado" antes de "aguardando";
// - entrega nunca fica "pronto para retirada" e vice-versa.
export function statusPermitidos(tipo: TipoEntrega, forma: FormaPagamento): StatusPedido[] {
  const pagamento =
    forma === FormaPagamento.PIX ? [StatusPedido.AGUARDANDO_PAGAMENTO, StatusPedido.PAGAMENTO_APROVADO] : [];
  const etapaDeSaida =
    tipo === TipoEntrega.ENTREGA ? StatusPedido.EM_ROTA_ENTREGA : StatusPedido.PRONTO_RETIRADA;
  return [
    StatusPedido.PEDIDO_RECEBIDO,
    ...pagamento,
    StatusPedido.AGUARDANDO,
    StatusPedido.EM_PRODUCAO,
    etapaDeSaida,
    StatusPedido.FINALIZADO,
  ];
}

const TENTATIVAS_CODIGO = 5;

const incluirItens = {
  itens: { include: { sabor: { select: { id: true, nome: true } } } },
  bebidas: { orderBy: { id: "asc" as const } },
};

const paraDecimal = (centavos: number) => (centavos / 100).toFixed(2);

function codigoDuplicado(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === "P2002";
}

export async function criarPedido(input: CriarPedidoInput) {
  await aplicarReajustesVencidos();
  // Vale o preço do dia para o qual o pedido é (o agendado, ou hoje), não o do dia em que foi feito.
  const [faixas, config, reajuste] = await Promise.all([
    prisma.faixaPreco.findMany(),
    prisma.configuracao.findUniqueOrThrow({ where: { id: 1 } }),
    obterReajusteDoDia(diaEmBrasilia(input.horarioAgendado ?? new Date())),
  ]);

  validarPedidoNoFuncionamento(
    config,
    { tipoEntrega: input.tipoEntrega, horarioAgendado: input.horarioAgendado ?? null },
    new Date(),
  );

  if (input.sabores.length > 0) {
    const ids = input.sabores.map((s) => s.saborId);
    const ativos = await prisma.sabor.count({ where: { id: { in: ids }, ativo: true } });
    if (ativos !== ids.length) {
      throw new SaborInvalidoError("Um ou mais sabores não existem ou estão indisponíveis.");
    }
  }

  // O congelado tem tabela própria e não entra no reajuste programado.
  const congelado =
    input.preparo === TipoPreparo.CONGELADO && config.vendaCongeladoAtiva
      ? tabelaCongelado(faixas, config.valorCongeladoAcimaDe100)
      : null;
  if (input.preparo === TipoPreparo.CONGELADO && !congelado) {
    throw new RegraDeNegocioError("O salgado congelado não está disponível no momento.");
  }
  const tabela = congelado
    ? { faixas: congelado.faixas, valorUnidadeAcimaDe100: congelado.valorPorUnidade }
    : {
        faixas: reajuste?.faixas ?? faixas,
        valorUnidadeAcimaDe100: reajuste?.valorUnidadeAcimaDe100 ?? config.valorUnidadeAcimaDe100,
      };

  const preco = calcularPreco({
    quantidade: input.quantidade,
    tipoEntrega: input.tipoEntrega,
    faixas: tabela.faixas.map((f) => ({ quantidade: f.quantidade, valorCentavos: paraCentavos(f.valor) })),
    config: {
      valorUnidadeAcimaDe100Centavos: paraCentavos(tabela.valorUnidadeAcimaDe100),
      taxaEntregaCentavos: paraCentavos(config.taxaEntregaDe50a199),
      taxaEntregaAte49Centavos: paraCentavos(config.taxaEntregaAte49),
      entregaGratisAPartirDe: config.entregaGratisAPartirDe,
    },
  });

  // Bebidas: a escolha é obrigatória (uma ou mais bebidas, ou lista vazia = não quer) enquanto a venda
  // está ligada e há bebidas ativas.
  const bebidasDisponiveis = config.vendaBebidasAtiva
    ? await prisma.bebida.findMany({ where: { ativo: true }, select: { id: true, nome: true, preco: true } })
    : [];
  if (input.bebidas === undefined && bebidasDisponiveis.length > 0) {
    throw new RegraDeNegocioError('Escolha as bebidas ou marque "Não quero bebida".');
  }
  const bebidasPedidas = (input.bebidas ?? []).map((item) => {
    const bebida = bebidasDisponiveis.find((b) => b.id === item.bebidaId);
    if (!bebida) throw new RegraDeNegocioError("Uma das bebidas escolhidas não existe ou está indisponível.");
    return { nome: bebida.nome, valorUnitario: paraDecimal(paraCentavos(bebida.preco)), quantidade: item.quantidade };
  });
  const totalBebidasCentavos = bebidasPedidas.reduce(
    (soma, b) => soma + Math.round(Number(b.valorUnitario) * 100) * b.quantidade,
    0,
  );
  // O cupom vale sobre salgados + bebidas; a entrega não tem desconto.
  const cupom = input.cupom ? await validarCupom(input.cupom, input.telefone) : null;
  const descontoCentavos = cupom
    ? calcularDesconto(
        preco.subtotalCentavos + totalBebidasCentavos,
        cupom.tipoDesconto,
        cupom.valorCentavos,
        cupom.maximoCentavos,
      )
    : 0;
  const totalCentavos = preco.totalCentavos + totalBebidasCentavos - descontoCentavos;

  // Pedido misto vira um único item sem sabor.
  const itens =
    input.sabores.length > 0
      ? input.sabores.map((s) => ({ saborId: s.saborId, quantidade: s.quantidade ?? null }))
      : [{ saborId: null, quantidade: input.quantidade }];

  const ehEntrega = input.tipoEntrega === TipoEntrega.ENTREGA;
  const ehPix = input.formaPagamento === FormaPagamento.PIX;
  const prazoPix = ehPix
    ? calcularPrazoPix({
        agora: new Date(),
        horarioAgendado: input.horarioAgendado ?? null,
        quantidade: input.quantidade,
        horasAteLimite: config.pixAntecedenciaAteLimiteHoras,
        horasAcimaLimite: config.pixAntecedenciaAcimaLimiteHoras,
      })
    : null;

  const precisaTroco = input.formaPagamento === FormaPagamento.DINHEIRO && input.precisaTroco;
  const trocoParaCentavos = precisaTroco && input.trocoPara ? Math.round(input.trocoPara * 100) : null;
  if (trocoParaCentavos !== null && trocoParaCentavos <= totalCentavos) {
    throw new RegraDeNegocioError(
      `O valor para o troco deve ser maior que o total do pedido (R$ ${paraDecimal(totalCentavos).replace(".", ",")}).`,
    );
  }

  for (let tentativa = 1; ; tentativa++) {
    try {
      const criacao = prisma.pedido.create({
        data: {
          codigo: gerarCodigoPedido(),
          nomeCliente: input.nomeCliente,
          telefone: input.telefone,
          preparo: input.preparo,
          tipoEntrega: input.tipoEntrega,
          endereco: ehEntrega ? (input.endereco ?? null) : null,
          numero: ehEntrega ? (input.numero ?? null) : null,
          bairro: ehEntrega ? (input.bairro ?? null) : null,
          pontoReferencia: ehEntrega ? (input.pontoReferencia ?? null) : null,
          observacao: input.observacao ?? null,
          enderecoRetirada: ehEntrega ? null : (config.enderecoRetirada ?? null),
          horarioAgendado: input.horarioAgendado ?? null,
          formaPagamento: input.formaPagamento,
          precisaTroco,
          trocoPara: trocoParaCentavos === null ? null : paraDecimal(trocoParaCentavos),
          status: StatusPedido.PEDIDO_RECEBIDO,
          pixAntecedenciaHoras: prazoPix?.horasAntecedencia ?? null,
          pagarAte: prazoPix?.pagarAte ?? null,
          quantidadeTotal: input.quantidade,
          subtotal: paraDecimal(preco.subtotalCentavos),
          taxaEntrega: paraDecimal(preco.taxaEntregaCentavos),
          total: paraDecimal(totalCentavos),
          ...(cupom && {
            cupomId: cupom.id,
            cupomCodigo: cupom.codigo,
            cupomUso: chaveDeUso(cupom, input.telefone),
            desconto: paraDecimal(descontoCentavos),
          }),
          bebidas: { create: bebidasPedidas },
          itens: { create: itens },
        },
        include: incluirItens,
      });
      if (cupom?.tipo !== TipoCupom.EXCLUSIVO) return await criacao;
      // Uso exclusivo: o cupom é desativado junto com a criação do pedido (ou acontecem os dois, ou nenhum).
      const [pedido] = await prisma.$transaction([
        criacao,
        prisma.cupom.update({ where: { id: cupom.id }, data: { ativo: false, desativadoEm: new Date() } }),
      ]);
      return pedido;
    } catch (err) {
      if (!codigoDuplicado(err)) throw err;
      // Outro pedido pode ter usado o cupom neste instante: se for o caso, avisa o cliente.
      if (cupom) await validarCupom(cupom.codigo, input.telefone);
      // Senão foi colisão do código do pedido: sorteia outro.
      if (tentativa >= TENTATIVAS_CODIGO) throw err;
    }
  }
}

const ESPERA_STATUS_AUTOMATICO_MS = 60_000;

// Mudanças de status sem clique, cada uma 1 minuto depois:
// - PEDIDO_RECEBIDO -> AGUARDANDO_PAGAMENTO (Pix) ou AGUARDANDO (dinheiro ou cartão), contado da criação;
// - PAGAMENTO_APROVADO -> AGUARDANDO, contado de quando entrou nessa etapa (sem a data, pedido aprovado
//   antes de ela existir, muda na hora).
// Na Vercel não há processo em segundo plano (e o cron do plano Hobby é diário), então a virada é aplicada
// na leitura: toda consulta de pedido atualiza antes os que já passaram do prazo. Se o admin voltar para
// "pedido recebido", o status fica onde ele deixou (ver atualizarStatusPedido).
async function aplicarStatusAutomaticos() {
  const agora = new Date();
  const prazo = new Date(agora.getTime() - ESPERA_STATUS_AUTOMATICO_MS);
  const recebidos = { status: StatusPedido.PEDIDO_RECEBIDO, recebidoEm: null, criadoEm: { lte: prazo } };

  await prisma.pedido.updateMany({
    where: { ...recebidos, formaPagamento: FormaPagamento.PIX },
    data: { status: StatusPedido.AGUARDANDO_PAGAMENTO, recebidoEm: agora },
  });
  await prisma.pedido.updateMany({
    where: { ...recebidos, formaPagamento: { not: FormaPagamento.PIX } },
    data: { status: StatusPedido.AGUARDANDO, recebidoEm: agora },
  });
  await prisma.pedido.updateMany({
    where: {
      status: StatusPedido.PAGAMENTO_APROVADO,
      OR: [{ pagamentoAprovadoEm: null }, { pagamentoAprovadoEm: { lte: prazo } }],
    },
    data: { status: StatusPedido.AGUARDANDO },
  });
}

export async function buscarPedidoPorCodigo(codigo: string) {
  await aplicarStatusAutomaticos();
  return prisma.pedido.findUnique({ where: { codigo }, include: incluirItens });
}

export type PedidoComItens = NonNullable<Awaited<ReturnType<typeof buscarPedidoPorCodigo>>>;

// O admin pode voltar uma etapa (para corrigir um clique errado); só não pode usar uma etapa
// que não existe para aquele pedido. Manter o status atual é sempre aceito (pedidos antigos).
export async function atualizarStatusPedido(codigo: string, status: StatusPedido) {
  // Aplica as viradas automáticas antes: senão elas poderiam acontecer depois e desfazer a escolha do admin.
  await aplicarStatusAutomaticos();
  const pedido = await prisma.pedido.findUnique({
    where: { codigo },
    select: { tipoEntrega: true, formaPagamento: true, status: true },
  });
  if (!pedido) throw new NaoEncontradoError("Pedido não encontrado.");

  const permitidos = statusPermitidos(pedido.tipoEntrega, pedido.formaPagamento);
  if (status !== pedido.status && !permitidos.includes(status)) {
    const existeNoTipo = statusPermitidos(pedido.tipoEntrega, FormaPagamento.PIX).includes(status);
    throw new RegraDeNegocioError(
      existeNoTipo
        ? `O status ${status} não existe para pedidos pagos sem Pix.`
        : `O status ${status} não existe para pedidos de ${pedido.tipoEntrega === TipoEntrega.ENTREGA ? "entrega" : "retirada"}.`,
    );
  }

  const mudou = status !== pedido.status;

  return prisma.pedido.update({
    where: { codigo },
    data: {
      status,
      // Voltou para "pedido recebido": não passa sozinho de novo.
      ...(mudou && status === StatusPedido.PEDIDO_RECEBIDO && { recebidoEm: new Date() }),
      // Entrar em "pagamento aprovado" (aprovando ou voltando) inicia a contagem para "aguardando".
      ...(mudou && status === StatusPedido.PAGAMENTO_APROVADO && { pagamentoAprovadoEm: new Date() }),
    },
    include: incluirItens,
  });
}

// Pedido que já saiu (em rota de entrega ou pronto para retirada) não precisa mais de clique manual:
// todo dia às 22h (Brasília), horário em que o estabelecimento certamente já fechou, esses pedidos viram
// FINALIZADO. Chamada pelo cron da Vercel (vercel.json) via GET /cron/finalizar-pedidos. Devolve quantos
// pedidos foram finalizados.
export async function finalizarPedidosEmAberto() {
  const { count } = await prisma.pedido.updateMany({
    where: { status: { in: [StatusPedido.EM_ROTA_ENTREGA, StatusPedido.PRONTO_RETIRADA] } },
    data: { status: StatusPedido.FINALIZADO },
  });
  return count;
}

// Pedidos sem horário agendado ("para quando ficar pronto"): o admin informa quanto tempo vai levar
// e a previsão passa a contar a partir de agora.
export async function definirTempoPreparoPedido(codigo: string, minutos: number) {
  const pedido = await prisma.pedido.findUnique({ where: { codigo }, select: { horarioAgendado: true } });
  if (!pedido) throw new NaoEncontradoError("Pedido não encontrado.");
  if (pedido.horarioAgendado) {
    throw new RegraDeNegocioError("Este pedido tem horário agendado; o tempo de preparo só vale para pedidos sem horário.");
  }

  return prisma.pedido.update({
    where: { codigo },
    data: { tempoPreparoMin: minutos, previsaoEm: new Date(Date.now() + minutos * 60_000) },
    include: incluirItens,
  });
}

// Exclusão definitiva: os itens do pedido são apagados junto (onDelete: Cascade).
export async function excluirPedido(codigo: string) {
  try {
    await prisma.pedido.delete({ where: { codigo } });
  } catch (err) {
    if (codigoErroPrisma(err) === "P2025") throw new NaoEncontradoError("Pedido não encontrado.");
    throw err;
  }
}

// Datas do filtro valem no horário de Brasília (UTC-3, sem horário de verão).
const inicioDoDia = (dia: string) => new Date(`${dia}T00:00:00.000-03:00`);
const fimDoDia = (dia: string) => new Date(`${dia}T23:59:59.999-03:00`);

export async function listarPedidos(filtros: { status?: StatusPedido; de?: string; ate?: string }) {
  await aplicarStatusAutomaticos();
  return prisma.pedido.findMany({
    where: {
      ...(filtros.status && { status: filtros.status }),
      ...((filtros.de || filtros.ate) && {
        criadoEm: {
          ...(filtros.de && { gte: inicioDoDia(filtros.de) }),
          ...(filtros.ate && { lte: fimDoDia(filtros.ate) }),
        },
      }),
    },
    include: incluirItens,
    orderBy: { criadoEm: "desc" },
    take: 1000, // um mês de pedidos cabe com folga
  });
}
