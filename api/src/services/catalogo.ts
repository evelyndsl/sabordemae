import type { TipoChavePix } from "../generated/prisma/enums.js";
import { ConflitoError, NaoEncontradoError, RegraDeNegocioError, codigoErroPrisma } from "../lib/errors.js";
import { PIX_CHAVE_PADRAO, chaveParaCopiar } from "../lib/pix.js";
import { prisma } from "../lib/prisma.js";
import {
  LIMITE_TABELA,
  PASSO_QUANTIDADE,
  QUANTIDADE_MAXIMA,
  QUANTIDADE_MINIMA,
} from "./preco.js";
import { diaEmBrasilia } from "./prazoPix.js";

// Por quantos dias o app continua avisando que os preços mudaram.
export const DIAS_AVISO_REAJUSTE = 30;

const emReais = (centavos: number) => (centavos / 100).toFixed(2);
const paraDecimal = (reais: number) => emReais(Math.round(reais * 100));

export function obterConfiguracao() {
  return prisma.configuracao.findUniqueOrThrow({ where: { id: 1 } });
}

// Leituras (usadas pelas rotas públicas e como resposta das edições do admin)

export function listarSabores() {
  return prisma.sabor.findMany({
    where: { ativo: true },
    orderBy: { id: "asc" },
    select: { id: true, nome: true },
  });
}

export function listarTodosSabores() {
  return prisma.sabor.findMany({
    orderBy: { id: "asc" },
    select: { id: true, nome: true, ativo: true },
  });
}

type Tabela = { faixas: { quantidade: number; valor: string }[]; valorUnidadeAcimaDe100: string };

const paraTabela = (r: { faixas: unknown; valorUnidadeAcimaDe100: { toFixed(c: number): string } }): Tabela => ({
  faixas: r.faixas as Tabela["faixas"],
  valorUnidadeAcimaDe100: r.valorUnidadeAcimaDe100.toFixed(2),
});

const gravarTabelaAtual = (tabela: Tabela) => [
  ...tabela.faixas.map((f) =>
    prisma.faixaPreco.update({ where: { quantidade: f.quantidade }, data: { valor: f.valor } }),
  ),
  prisma.configuracao.update({
    where: { id: 1 },
    data: { valorUnidadeAcimaDe100: tabela.valorUnidadeAcimaDe100 },
  }),
];

// Reajuste cujo dia chegou vira a tabela atual. Como nos status automáticos, é aplicado na leitura
// (na Vercel não há processo em segundo plano). Chamar antes de ler ou alterar os preços.
export async function aplicarReajustesVencidos() {
  const vencidos = await prisma.reajustePreco.findMany({
    where: { aPartirDe: { lte: diaEmBrasilia(new Date()) } },
    orderBy: { aPartirDe: "asc" },
  });
  const ultimo = vencidos.at(-1);
  if (!ultimo) return;

  await prisma.$transaction([
    ...gravarTabelaAtual(paraTabela(ultimo)),
    prisma.configuracao.update({ where: { id: 1 }, data: { reajusteAplicadoEm: ultimo.aPartirDe } }),
    prisma.reajustePreco.deleteMany({ where: { id: { in: vencidos.map((r) => r.id) } } }),
  ]);
}

/** Reajuste que vale no dia informado (AAAA-MM-DD); null quando vale a tabela atual. */
export async function obterReajusteDoDia(dia: string) {
  const reajuste = await prisma.reajustePreco.findFirst({
    where: { aPartirDe: { lte: dia } },
    orderBy: { aPartirDe: "desc" },
  });
  return reajuste && paraTabela(reajuste);
}

/** Preços do congelado; null enquanto não estiverem todos preenchidos (a loja não oferece). */
export function tabelaCongelado(
  faixas: { quantidade: number; valorCongelado: { toFixed(c: number): string } | null }[],
  valorAcima: { toFixed(c: number): string } | null,
) {
  if (!valorAcima || faixas.length === 0 || faixas.some((f) => !f.valorCongelado)) return null;
  return {
    faixas: faixas.map((f) => ({ quantidade: f.quantidade, valor: f.valorCongelado!.toFixed(2) })),
    valorPorUnidade: valorAcima.toFixed(2),
  };
}

/** Reajuste recente que o app ainda deve avisar; null quando não há ou já passaram os 30 dias. */
export function avisoReajuste(desde: string | null, agora = new Date()) {
  if (!desde) return null;
  const limite = diaEmBrasilia(new Date(agora.getTime() - DIAS_AVISO_REAJUSTE * 24 * 3600_000));
  if (desde <= limite) return null;
  const ate = new Date(new Date(`${desde}T12:00:00-03:00`).getTime() + (DIAS_AVISO_REAJUSTE - 1) * 24 * 3600_000);
  return { desde, ate: diaEmBrasilia(ate) };
}

export async function obterValores() {
  await aplicarReajustesVencidos();
  const [faixas, config, programados] = await Promise.all([
    prisma.faixaPreco.findMany({ orderBy: { quantidade: "asc" } }),
    obterConfiguracao(),
    prisma.reajustePreco.findMany({ orderBy: { aPartirDe: "asc" } }),
  ]);

  return {
    faixas: faixas.map((f) => ({ quantidade: f.quantidade, valor: f.valor.toFixed(2) })),
    acimaDe: {
      quantidade: LIMITE_TABELA,
      valorPorUnidade: config.valorUnidadeAcimaDe100.toFixed(2),
    },
    // `congelado` é o que está à venda; `congeladoCadastrado`, o que o painel edita (ligado ou não).
    congelado: config.vendaCongeladoAtiva ? tabelaCongelado(faixas, config.valorCongeladoAcimaDe100) : null,
    congeladoCadastrado: tabelaCongelado(faixas, config.valorCongeladoAcimaDe100),
    reajusteRecente: avisoReajuste(config.reajusteAplicadoEm),
    quantidadeMinima: QUANTIDADE_MINIMA,
    quantidadeMaxima: QUANTIDADE_MAXIMA,
    passo: PASSO_QUANTIDADE,
    programados: programados.map((r) => {
      const tabela = paraTabela(r);
      return { aPartirDe: r.aPartirDe, faixas: tabela.faixas, valorPorUnidade: tabela.valorUnidadeAcimaDe100 };
    }),
  };
}

export async function obterTempoPreparo() {
  const config = await obterConfiguracao();
  return { minimoMin: config.tempoPreparoMinimoMin, maximoMin: config.tempoPreparoMaximoMin };
}

export async function obterTaxasEntrega() {
  const config = await obterConfiguracao();
  return {
    taxaAte49: config.taxaEntregaAte49.toFixed(2),
    taxaDe50a199: config.taxaEntregaDe50a199.toFixed(2),
    entregaGratisAPartirDe: config.entregaGratisAPartirDe,
  };
}

export async function obterPix() {
  const config = await obterConfiguracao();
  return {
    tipo: config.tipoChavePix,
    chave: config.chavePix,
    chaveParaCopiar: chaveParaCopiar(config.tipoChavePix, config.chavePix),
    configurada: config.chavePix !== PIX_CHAVE_PADRAO,
    titular: config.titularPix,
    banco: config.bancoPix,
    whatsapp: config.whatsappEstabelecimento,
    antecedencia: {
      ateLimiteHoras: config.pixAntecedenciaAteLimiteHoras,
      acimaLimiteHoras: config.pixAntecedenciaAcimaLimiteHoras,
      limiteUnidades: LIMITE_TABELA,
    },
  };
}

// Edições do admin

export async function atualizarTempoPreparo(dados: { minimoMin: number; maximoMin: number }) {
  await prisma.configuracao.update({
    where: { id: 1 },
    data: { tempoPreparoMinimoMin: dados.minimoMin, tempoPreparoMaximoMin: dados.maximoMin },
  });
  return obterTempoPreparo();
}

export async function atualizarTaxasEntrega(dados: { taxaAte49: number; taxaDe50a199: number }) {
  await prisma.configuracao.update({
    where: { id: 1 },
    data: {
      taxaEntregaAte49: paraDecimal(dados.taxaAte49),
      taxaEntregaDe50a199: paraDecimal(dados.taxaDe50a199),
    },
  });
  return obterTaxasEntrega();
}

export async function atualizarPix(dados: {
  tipo: TipoChavePix;
  chave: string;
  titular?: string | null;
  banco?: string | null;
  whatsapp?: string | null;
  antecedenciaAteLimiteHoras?: number;
  antecedenciaAcimaLimiteHoras?: number;
}) {
  await prisma.configuracao.update({
    where: { id: 1 },
    data: {
      tipoChavePix: dados.tipo,
      chavePix: dados.chave,
      // Campos ausentes não alteram o que já está salvo; null apaga.
      ...(dados.titular !== undefined && { titularPix: dados.titular }),
      ...(dados.banco !== undefined && { bancoPix: dados.banco }),
      ...(dados.whatsapp !== undefined && { whatsappEstabelecimento: dados.whatsapp }),
      ...(dados.antecedenciaAteLimiteHoras !== undefined && {
        pixAntecedenciaAteLimiteHoras: dados.antecedenciaAteLimiteHoras,
      }),
      ...(dados.antecedenciaAcimaLimiteHoras !== undefined && {
        pixAntecedenciaAcimaLimiteHoras: dados.antecedenciaAcimaLimiteHoras,
      }),
    },
  });
  return obterPix();
}

type DadosTabela = { faixas: { quantidade: number; valor: number }[]; valorUnidadeAcimaDe100: number };

const emDecimais = (dados: DadosTabela): Tabela => ({
  faixas: dados.faixas.map((f) => ({ quantidade: f.quantidade, valor: paraDecimal(f.valor) })),
  valorUnidadeAcimaDe100: paraDecimal(dados.valorUnidadeAcimaDe100),
});

export async function atualizarValores(dados: DadosTabela) {
  // Senão um reajuste vencido ainda não aplicado sobrescreveria esta edição depois.
  await aplicarReajustesVencidos();
  await prisma.$transaction(gravarTabelaAtual(emDecimais(dados)));
  return obterValores();
}

// O reajuste programado vale só para o frito; o congelado muda na hora.
export async function atualizarValoresCongelado(dados: DadosTabela) {
  const tabela = emDecimais(dados);
  await prisma.$transaction([
    ...tabela.faixas.map((f) =>
      prisma.faixaPreco.update({ where: { quantidade: f.quantidade }, data: { valorCongelado: f.valor } }),
    ),
    prisma.configuracao.update({
      where: { id: 1 },
      data: { valorCongeladoAcimaDe100: tabela.valorUnidadeAcimaDe100 },
    }),
  ]);
  return obterValores();
}

/** Liga ou desliga a venda do congelado, sem mexer nos preços salvos. */
export async function definirVendaCongelado(ativa: boolean) {
  if (ativa) {
    const [faixas, config] = await Promise.all([prisma.faixaPreco.findMany(), obterConfiguracao()]);
    if (!tabelaCongelado(faixas, config.valorCongeladoAcimaDe100)) {
      throw new RegraDeNegocioError("Salve os preços do congelado antes de ativar a venda.");
    }
  }
  await prisma.configuracao.update({ where: { id: 1 }, data: { vendaCongeladoAtiva: ativa } });
  return obterValores();
}

/** Liga (contando de hoje) ou tira o aviso de reajuste, para mudanças feitas direto na tabela atual. */
export async function definirAvisoReajuste(ativo: boolean) {
  await aplicarReajustesVencidos();
  await prisma.configuracao.update({
    where: { id: 1 },
    data: { reajusteAplicadoEm: ativo ? diaEmBrasilia(new Date()) : null },
  });
  return obterValores();
}

/** Cria o reajuste da data, ou substitui o que já existir nela. */
export async function programarValores({ aPartirDe, ...dados }: DadosTabela & { aPartirDe: string }) {
  if (aPartirDe <= diaEmBrasilia(new Date())) {
    throw new RegraDeNegocioError("A data do reajuste deve ser a partir de amanhã.");
  }
  const tabela = emDecimais(dados);
  await prisma.reajustePreco.upsert({
    where: { aPartirDe },
    create: { aPartirDe, ...tabela },
    update: tabela,
  });
  return obterValores();
}

export async function cancelarReajuste(aPartirDe: string) {
  await aplicarReajustesVencidos();
  const { count } = await prisma.reajustePreco.deleteMany({ where: { aPartirDe } });
  if (!count) throw new NaoEncontradoError("Não há reajuste programado para essa data.");
  return obterValores();
}

export async function criarSabor(nome: string) {
  try {
    return await prisma.sabor.create({
      data: { nome },
      select: { id: true, nome: true, ativo: true },
    });
  } catch (err) {
    if (codigoErroPrisma(err) === "P2002") throw new ConflitoError("Já existe um sabor com esse nome.");
    throw err;
  }
}

// Sabores não são apagados (pedidos antigos os referenciam): "remover" é desativar.
export async function atualizarSabor(id: number, dados: { nome?: string; ativo?: boolean }) {
  try {
    return await prisma.sabor.update({
      where: { id },
      data: dados,
      select: { id: true, nome: true, ativo: true },
    });
  } catch (err) {
    const codigo = codigoErroPrisma(err);
    if (codigo === "P2025") throw new NaoEncontradoError("Sabor não encontrado.");
    if (codigo === "P2002") throw new ConflitoError("Já existe um sabor com esse nome.");
    throw err;
  }
}
