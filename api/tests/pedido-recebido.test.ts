import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { autenticar, criarApp, criarPedidoDireto, encerrar, obterPrisma, salvarConfiguracao } from "./helpers.js";

let app: FastifyInstance;
let admin: { authorization: string };
let restaurarConfiguracao: () => Promise<void>;
const codigosCriados: string[] = [];

// Pedido só pode ser criado com a loja aberta.
const ABERTO = {
  estabelecimentoFechado: false,
  horarioAbertura: null,
  horarioFechamento: null,
  diasAtendimento: [0, 1, 2, 3, 4, 5, 6],
  entregaSuspensaEm: null,
  feriasInicio: null,
  feriasFim: null,
};

/** Cria um pedido de retirada e finge que ele foi feito há `minutos`. */
async function pedidoFeitoHa(
  minutos: number,
  opcoes: { formaPagamento?: "DINHEIRO" | "CARTAO" | "PIX"; agendado?: boolean } = {},
) {
  const prisma = await obterPrisma();
  await prisma.configuracao.update({ where: { id: 1 }, data: ABERTO });
  const pedido = await criarPedidoDireto({
    quantidade: 30,
    tipoEntrega: "RETIRADA",
    formaPagamento: opcoes.formaPagamento,
    horarioAgendado: opcoes.agendado === false ? null : undefined,
  });
  codigosCriados.push(pedido.codigo);
  await prisma.pedido.update({
    where: { codigo: pedido.codigo },
    data: { criadoEm: new Date(Date.now() - minutos * 60_000) },
  });
  return pedido.codigo;
}

const statusPublico = async (codigo: string) =>
  (await app.inject({ method: "GET", url: `/pedido/${codigo}` })).json().status;

const mudarStatus = (codigo: string, status: string) =>
  app.inject({ method: "PUT", url: `/pedido/${codigo}/status`, headers: admin, payload: { status } });

beforeAll(async () => {
  app = await criarApp();
  admin = await autenticar(app);
  restaurarConfiguracao = await salvarConfiguracao();
});

afterAll(async () => {
  await restaurarConfiguracao();
  await (await obterPrisma()).pedido.deleteMany({ where: { codigo: { in: codigosCriados } } });
  await encerrar(app);
});

describe("status automático depois de PEDIDO_RECEBIDO", () => {
  it.each([
    ["DINHEIRO", true, "AGUARDANDO"],
    ["DINHEIRO", false, "AGUARDANDO"],
    ["CARTAO", true, "AGUARDANDO"],
    ["CARTAO", false, "AGUARDANDO"],
    ["PIX", true, "AGUARDANDO_PAGAMENTO"],
    ["PIX", false, "AGUARDANDO_PAGAMENTO"],
  ] as const)("pedido com %s (agendado: %s) vira %s após 1 minuto", async (formaPagamento, agendado, esperado) => {
    const codigo = await pedidoFeitoHa(3, { formaPagamento, agendado });

    expect(await statusPublico(codigo)).toBe(esperado);
  });

  it.each(["DINHEIRO", "PIX"] as const)("antes de 1 minuto o pedido com %s continua recebido", async (formaPagamento) => {
    const codigo = await pedidoFeitoHa(0.5, { formaPagamento });

    expect(await statusPublico(codigo)).toBe("PEDIDO_RECEBIDO");
  });

  it("a listagem do painel já aplica a mudança antes de filtrar", async () => {
    const codigo = await pedidoFeitoHa(3);

    const res = await app.inject({ method: "GET", url: "/pedidos?status=AGUARDANDO", headers: admin });

    expect(res.json().map((p: { codigo: string }) => p.codigo)).toContain(codigo);
  });

  it("se o admin voltar para pedido recebido, não muda sozinho de novo", async () => {
    const codigo = await pedidoFeitoHa(3);
    expect(await statusPublico(codigo)).toBe("AGUARDANDO");

    expect((await mudarStatus(codigo, "PEDIDO_RECEBIDO")).statusCode).toBe(200);

    expect(await statusPublico(codigo)).toBe("PEDIDO_RECEBIDO");
  });

  it("pedido sem Pix não aceita as etapas de pagamento", async () => {
    const codigo = await pedidoFeitoHa(3);

    expect((await mudarStatus(codigo, "AGUARDANDO_PAGAMENTO")).statusCode).toBe(400);
    expect((await mudarStatus(codigo, "PAGAMENTO_APROVADO")).statusCode).toBe(400);
  });
});

describe("status automático depois de PAGAMENTO_APROVADO", () => {
  /** Finge que o pagamento foi aprovado há `minutos`. */
  async function aprovadoHa(codigo: string, minutos: number) {
    await (await obterPrisma()).pedido.update({
      where: { codigo },
      data: { pagamentoAprovadoEm: new Date(Date.now() - minutos * 60_000) },
    });
  }

  async function pedidoAprovado() {
    const codigo = await pedidoFeitoHa(3, { formaPagamento: "PIX" });
    expect((await mudarStatus(codigo, "PAGAMENTO_APROVADO")).statusCode).toBe(200);
    return codigo;
  }

  it("continua aprovado antes de 1 minuto e depois vira aguardando", async () => {
    const codigo = await pedidoAprovado();
    expect(await statusPublico(codigo)).toBe("PAGAMENTO_APROVADO");

    await aprovadoHa(codigo, 2);

    expect(await statusPublico(codigo)).toBe("AGUARDANDO");
  });

  it("aprovar ainda em pedido recebido também inicia a contagem", async () => {
    const codigo = await pedidoFeitoHa(0, { formaPagamento: "PIX" });
    expect((await mudarStatus(codigo, "PAGAMENTO_APROVADO")).statusCode).toBe(200);

    await aprovadoHa(codigo, 2);

    expect(await statusPublico(codigo)).toBe("AGUARDANDO");
  });

  it("pedido aprovado sem a data da aprovação vira aguardando", async () => {
    const codigo = await pedidoAprovado();
    await (await obterPrisma()).pedido.update({ where: { codigo }, data: { pagamentoAprovadoEm: null } });

    expect(await statusPublico(codigo)).toBe("AGUARDANDO");
  });

  it("se o admin voltar para pagamento aprovado, a contagem recomeça", async () => {
    const codigo = await pedidoAprovado();
    await aprovadoHa(codigo, 2);
    expect(await statusPublico(codigo)).toBe("AGUARDANDO");

    expect((await mudarStatus(codigo, "PAGAMENTO_APROVADO")).statusCode).toBe(200);

    expect(await statusPublico(codigo)).toBe("PAGAMENTO_APROVADO");

    await aprovadoHa(codigo, 2);

    expect(await statusPublico(codigo)).toBe("AGUARDANDO");
  });
});
