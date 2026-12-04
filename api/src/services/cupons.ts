import { TipoCupom, TipoDesconto } from "../generated/prisma/enums.js";
import type { Prisma } from "../generated/prisma/client.js";
import { ConflitoError, NaoEncontradoError, RegraDeNegocioError, codigoErroPrisma } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import type { AtualizarCupomInput, CriarCupomInput } from "../schemas/cupons.js";
import { paraCentavos } from "./preco.js";
import { diaEmBrasilia } from "./prazoPix.js";

export class CupomInvalidoError extends RegraDeNegocioError {}

const cupomNaoEncontrado = () => new CupomInvalidoError("Cupom não encontrado. Confira o código.");

const formatarDia = (dia: string) => dia.split("-").reverse().join("/");

/** Desconto em centavos sobre a base (salgados + bebidas, sem a entrega). Nunca passa da base nem do teto. */
export function calcularDesconto(
  baseCentavos: number,
  tipo: TipoDesconto,
  valorCentavos: number,
  maximoCentavos: number | null = null,
) {
  // PERCENTUAL: valorCentavos é o percentual x 100 (10% = 1000).
  const desconto = tipo === TipoDesconto.PERCENTUAL ? Math.round((baseCentavos * valorCentavos) / 10_000) : valorCentavos;
  return Math.min(desconto, baseCentavos, maximoCentavos ?? baseCentavos);
}

/**
 * Chave que impede o reuso (coluna única no pedido):
 * - UNICO e EXCLUSIVO: um uso no total;
 * - PERIODO: um uso por cliente (identificado pelo telefone).
 * Excluir o pedido libera o uso.
 */
export const chaveDeUso = (cupom: { id: number; tipo: TipoCupom }, telefone: string) =>
  cupom.tipo === TipoCupom.PERIODO ? `${cupom.id}:${telefone}` : `${cupom.id}`;

/** Devolve o cupom se puder ser usado hoje. Sem telefone, o uso por cliente fica para a criação do pedido. */
export async function validarCupom(codigo: string, telefone?: string, agora = new Date()) {
  const cupom = await prisma.cupom.findUnique({ where: { codigo } });
  // O exclusivo é desativado ao ser usado: segue adiante para o cliente saber que já foi utilizado.
  if (!cupom || (!cupom.ativo && cupom.tipo !== TipoCupom.EXCLUSIVO)) throw cupomNaoEncontrado();

  const hoje = diaEmBrasilia(agora);
  if (cupom.inicio && hoje < cupom.inicio) {
    throw new CupomInvalidoError(`Este cupom só vale a partir de ${formatarDia(cupom.inicio)}.`);
  }
  if (cupom.fim && hoje > cupom.fim) throw new CupomInvalidoError("Este cupom expirou.");

  const umUsoNoTotal = cupom.tipo !== TipoCupom.PERIODO;
  if (umUsoNoTotal || telefone) {
    const usado = await prisma.pedido.findUnique({
      where: { cupomUso: chaveDeUso(cupom, telefone ?? "") },
      select: { id: true },
    });
    if (usado) {
      throw new CupomInvalidoError(
        umUsoNoTotal ? "Este cupom já foi utilizado." : "Você já utilizou este cupom.",
      );
    }
  }
  // Exclusivo desativado sem nenhum uso (pelo painel).
  if (!cupom.ativo) throw cupomNaoEncontrado();

  return {
    ...cupom,
    valorCentavos: paraCentavos(cupom.valor),
    maximoCentavos: cupom.descontoMaximo ? paraCentavos(cupom.descontoMaximo) : null,
  };
}

// ---------- Painel ----------

const comUsos = { _count: { select: { pedidos: true } } } as const;

const formatar = (c: Prisma.CupomGetPayload<{ include: typeof comUsos }>) => ({
  id: c.id,
  codigo: c.codigo,
  tipo: c.tipo,
  tipoDesconto: c.tipoDesconto,
  valor: c.valor.toFixed(2),
  descontoMaximo: c.descontoMaximo?.toFixed(2) ?? null,
  inicio: c.inicio,
  fim: c.fim,
  ativo: c.ativo,
  usos: c._count.pedidos,
});

export async function listarCupons() {
  const cupons = await prisma.cupom.findMany({ orderBy: { id: "desc" }, include: comUsos });
  return cupons.map(formatar);
}

export async function criarCupom(dados: CriarCupomInput) {
  const porPeriodo = dados.tipo === TipoCupom.PERIODO;
  if (porPeriodo && dados.fim! < diaEmBrasilia(new Date())) {
    throw new CupomInvalidoError("O último dia de validade já passou.");
  }

  try {
    return formatar(
      await prisma.cupom.create({
        data: {
          codigo: dados.codigo,
          tipo: dados.tipo,
          tipoDesconto: dados.tipoDesconto,
          valor: dados.valor.toFixed(2),
          // Teto só faz sentido no percentual.
          descontoMaximo: dados.tipoDesconto === TipoDesconto.PERCENTUAL ? (dados.descontoMaximo?.toFixed(2) ?? null) : null,
          inicio: porPeriodo ? dados.inicio : null,
          fim: porPeriodo ? dados.fim : null,
        },
        include: comUsos,
      }),
    );
  } catch (err) {
    if (codigoErroPrisma(err) === "P2002") throw new ConflitoError("Já existe um cupom com este código.");
    throw err;
  }
}

// A data final pode mudar sempre (ex.: prorrogar uma promoção); a inicial, só enquanto ninguém usou o cupom.
export async function atualizarCupom(id: number, dados: AtualizarCupomInput) {
  const cupom = await prisma.cupom.findUnique({ where: { id }, include: comUsos });
  if (!cupom) throw new NaoEncontradoError("Cupom não encontrado.");

  if (dados.ativo && cupom.tipo === TipoCupom.EXCLUSIVO && cupom._count.pedidos > 0) {
    throw new CupomInvalidoError("Cupom de uso exclusivo já utilizado não pode ser reativado.");
  }

  const mudaInicio = dados.inicio !== undefined && dados.inicio !== cupom.inicio;
  const mudaFim = dados.fim !== undefined && dados.fim !== cupom.fim;
  if (mudaInicio || mudaFim) {
    if (cupom.tipo !== TipoCupom.PERIODO) throw new CupomInvalidoError("Só cupons por período têm datas.");
    if (mudaInicio && cupom._count.pedidos > 0) {
      throw new CupomInvalidoError("A data de início não pode mudar: este cupom já foi usado.");
    }
    const inicio = dados.inicio ?? cupom.inicio!;
    const fim = dados.fim ?? cupom.fim!;
    if (fim < inicio) throw new CupomInvalidoError("O último dia não pode ser antes do primeiro.");
    if (mudaFim && fim < diaEmBrasilia(new Date())) throw new CupomInvalidoError("O último dia de validade já passou.");
  }

  return formatar(
    await prisma.cupom.update({
      where: { id },
      data: {
        ativo: dados.ativo,
        // O prazo de limpeza conta de quando foi desativado; reativar zera.
        desativadoEm: dados.ativo === undefined || dados.ativo === cupom.ativo ? undefined : dados.ativo ? null : new Date(),
        inicio: mudaInicio ? dados.inicio : undefined,
        fim: mudaFim ? dados.fim : undefined,
      },
      include: comUsos,
    }),
  );
}

// Pelo painel, cupom usado só pode ser desativado; quem o apaga é a limpeza automática.
export async function excluirCupom(id: number) {
  const cupom = await prisma.cupom.findUnique({ where: { id }, include: comUsos });
  if (!cupom) throw new NaoEncontradoError("Cupom não encontrado.");
  if (cupom._count.pedidos > 0) throw new ConflitoError("Este cupom já foi usado e não pode ser excluído. Desative-o.");
  await prisma.cupom.delete({ where: { id } });
}

export const DIAS_ATE_APAGAR_CUPOM = 30;

/**
 * Apaga os cupons que não valem mais há 30 dias: desativados, de uso único ou exclusivo já usados e
 * por período expirados. Os pedidos mantêm o código e o desconto. Devolve quantos foram apagados.
 */
export async function apagarCuponsSemUso(agora = new Date()) {
  const limite = new Date(agora.getTime() - DIAS_ATE_APAGAR_CUPOM * 86_400_000);
  const { count } = await prisma.cupom.deleteMany({
    where: {
      OR: [
        { ativo: false, desativadoEm: { lte: limite } },
        { tipo: { not: TipoCupom.PERIODO }, pedidos: { some: { criadoEm: { lte: limite } } } },
        { tipo: TipoCupom.PERIODO, fim: { lt: diaEmBrasilia(limite) } },
      ],
    },
  });
  return count;
}
