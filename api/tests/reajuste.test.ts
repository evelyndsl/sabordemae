import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { autenticar, criarApp, criarPedidoDireto, encerrar, obterPrisma, salvarConfiguracao } from "./helpers.js";

const QUANTIDADES = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const tabela = { faixas: QUANTIDADES.map((q) => ({ quantidade: q, valor: q })), valorUnidadeAcimaDe100: 1 };

// Daqui a `dias` dias, ao meio-dia de Brasília.
const emDias = (dias: number) => {
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(Date.now() + dias * 24 * 3600_000),
  );
  return { dia, meioDia: new Date(`${dia}T12:00:00-03:00`) };
};

describe("reajuste de preço programado", () => {
  let app: FastifyInstance;
  let headers: { authorization: string };
  let restaurar: () => Promise<void>;

  const programar = (aPartirDe: string) =>
    app.inject({ method: "PUT", url: "/valores/programados", headers, payload: { aPartirDe, ...tabela } });
  const pedir = (quantidade: number, horarioAgendado: Date) =>
    criarPedidoDireto({ quantidade, tipoEntrega: "RETIRADA", horarioAgendado });

  beforeAll(async () => {
    app = await criarApp();
    headers = await autenticar(app);
    restaurar = await salvarConfiguracao();
    const prisma = await obterPrisma();
    // Sem restrição de horário, para o meio-dia agendado sempre ser aceito.
    await prisma.configuracao.update({
      where: { id: 1 },
      data: {
        horarioAbertura: null,
        horarioFechamento: null,
        estabelecimentoFechado: false,
        feriasInicio: null,
        feriasFim: null,
        diasAtendimento: { set: [0, 1, 2, 3, 4, 5, 6] },
      },
    });
  });

  beforeEach(async () => {
    await (await obterPrisma()).reajustePreco.deleteMany();
  });

  afterAll(async () => {
    await (await obterPrisma()).reajustePreco.deleteMany();
    await restaurar();
    await encerrar(app);
  });

  it("pedido agendado a partir da data usa o valor novo; antes dela, o atual", async () => {
    const res = await programar(emDias(5).dia);
    expect(res.statusCode).toBe(200);
    expect(res.json().programados).toHaveLength(1);

    expect((await pedir(50, emDias(4).meioDia)).subtotal.toFixed(2)).toBe("39.00");
    expect((await pedir(50, emDias(5).meioDia)).subtotal.toFixed(2)).toBe("50.00");
    expect((await pedir(110, emDias(6).meioDia)).subtotal.toFixed(2)).toBe("110.00");
  });

  it("quando o dia chega, o reajuste vira a tabela atual", async () => {
    const original = (await app.inject({ url: "/valores" })).json();
    const prisma = await obterPrisma();
    await prisma.reajustePreco.create({
      data: {
        aPartirDe: emDias(0).dia,
        faixas: QUANTIDADES.map((q) => ({ quantidade: q, valor: `${q}.00` })),
        valorUnidadeAcimaDe100: "1.00",
      },
    });

    const valores = (await app.inject({ url: "/valores" })).json();
    expect(valores.faixas[0].valor).toBe("10.00");
    expect(valores.acimaDe.valorPorUnidade).toBe("1.00");
    expect(valores.programados).toEqual([]);

    await app.inject({
      method: "PUT",
      url: "/valores",
      headers,
      payload: {
        faixas: original.faixas.map((f: { quantidade: number; valor: string }) => ({ ...f, valor: Number(f.valor) })),
        valorUnidadeAcimaDe100: Number(original.acimaDe.valorPorUnidade),
      },
    });
  });

  it("recusa data de hoje, exige admin e permite cancelar", async () => {
    expect((await programar(emDias(0).dia)).statusCode).toBe(400);

    const { dia } = emDias(3);
    const semToken = await app.inject({ method: "PUT", url: "/valores/programados", payload: { aPartirDe: dia, ...tabela } });
    expect(semToken.statusCode).toBe(401);

    await programar(dia);
    const cancelar = () => app.inject({ method: "DELETE", url: `/valores/programados/${dia}`, headers });
    expect((await cancelar()).json().programados).toEqual([]);
    expect((await cancelar()).statusCode).toBe(404);
  });

  it("depois que o preço novo passa a valer, o app avisa por 30 dias", async () => {
    const prisma = await obterPrisma();
    const avisar = async (dias: number) => {
      await prisma.configuracao.update({ where: { id: 1 }, data: { reajusteAplicadoEm: emDias(-dias).dia } });
      return (await app.inject({ url: "/valores" })).json().reajusteRecente;
    };
    expect((await avisar(0)).desde).toBe(emDias(0).dia);
    expect((await avisar(29)).ate).toBe(emDias(0).dia);
    expect(await avisar(30)).toBeNull();
  });

  it("reajuste que entra em vigor liga o aviso, e o admin pode tirar", async () => {
    const prisma = await obterPrisma();
    await prisma.configuracao.update({ where: { id: 1 }, data: { reajusteAplicadoEm: null } });
    const dia = emDias(0).dia;
    await prisma.reajustePreco.create({
      data: { aPartirDe: dia, faixas: tabela.faixas.map((f) => ({ ...f, valor: "1.00" })), valorUnidadeAcimaDe100: 1 },
    });
    expect((await app.inject({ url: "/valores" })).json().reajusteRecente.desde).toBe(dia);

    const tirar = await app.inject({ method: "PUT", url: "/valores/aviso-reajuste", headers, payload: { ativo: false } });
    expect(tirar.json().reajusteRecente).toBeNull();
  });
});
