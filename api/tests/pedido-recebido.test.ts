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

describe("status automático PEDIDO_RECEBIDO", () => {
  it.each(["DINHEIRO", "CARTAO"] as const)("pedido agendado com %s vira recebido após 1 minuto", async (formaPagamento) => {
    const codigo = await pedidoFeitoHa(3, { formaPagamento });

    expect(await statusPublico(codigo)).toBe("PEDIDO_RECEBIDO");
  });

  it("antes de 1 minuto continua aguardando", async () => {
    const codigo = await pedidoFeitoHa(0.5);

    expect(await statusPublico(codigo)).toBe("AGUARDANDO");
  });

  it("pedido assim que ficar pronto e pedido com Pix não mudam", async () => {
    const semHorario = await pedidoFeitoHa(3, { agendado: false });
    const pix = await pedidoFeitoHa(3, { formaPagamento: "PIX" });

    expect(await statusPublico(semHorario)).toBe("AGUARDANDO");
    expect(await statusPublico(pix)).toBe("AGUARDANDO_PAGAMENTO");
    expect((await mudarStatus(semHorario, "PEDIDO_RECEBIDO")).statusCode).toBe(400);
    expect((await mudarStatus(pix, "PEDIDO_RECEBIDO")).statusCode).toBe(400);
  });

  it("a listagem do painel já filtra pelo novo status", async () => {
    const codigo = await pedidoFeitoHa(3);

    const res = await app.inject({ method: "GET", url: "/pedidos?status=PEDIDO_RECEBIDO", headers: admin });

    expect(res.json().map((p: { codigo: string }) => p.codigo)).toContain(codigo);
  });

  it("se o admin voltar para aguardando, não vira recebido de novo", async () => {
    const codigo = await pedidoFeitoHa(3);
    expect(await statusPublico(codigo)).toBe("PEDIDO_RECEBIDO");

    expect((await mudarStatus(codigo, "AGUARDANDO")).statusCode).toBe(200);

    expect(await statusPublico(codigo)).toBe("AGUARDANDO");
  });
});
