import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { autenticar, criarApp, criarPedidoDireto, encerrar, obterPrisma } from "./helpers.js";

const QUANTIDADES = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const tabela = { faixas: QUANTIDADES.map((q) => ({ quantidade: q, valor: q / 2 })), valorUnidadeAcimaDe100: 0.5 };

describe("salgado congelado", () => {
  let app: FastifyInstance;
  let headers: { authorization: string };

  const salvar = () => app.inject({ method: "PUT", url: "/valores/congelado", headers, payload: tabela });
  const venda = (ativa: boolean) =>
    app.inject({ method: "PUT", url: "/valores/congelado/venda", headers, payload: { ativa } });
  // Deixa o banco como antes: sem preços de congelado e com a venda desligada.
  const remover = async () => {
    const prisma = await obterPrisma();
    await prisma.faixaPreco.updateMany({ data: { valorCongelado: null } });
    await prisma.configuracao.update({
      where: { id: 1 },
      data: { valorCongeladoAcimaDe100: null, vendaCongeladoAtiva: false },
    });
  };
  const pedir = (preparo?: "FRITO" | "CONGELADO", quantidade = 50) =>
    criarPedidoDireto({ quantidade, tipoEntrega: "RETIRADA", horarioAgendado: null, ...(preparo && { preparo }) });

  beforeAll(async () => {
    app = await criarApp();
    headers = await autenticar(app);
    await remover();
  });

  afterAll(async () => {
    await remover();
    await encerrar(app);
  });

  it("sem preços cadastrados, não é oferecido nem aceito", async () => {
    expect((await app.inject({ url: "/valores" })).json().congelado).toBeNull();
    await expect(pedir("CONGELADO")).rejects.toThrow("congelado");
  });

  it("só o admin cadastra os preços", async () => {
    const res = await app.inject({ method: "PUT", url: "/valores/congelado", payload: tabela });
    expect(res.statusCode).toBe(401);
  });

  it("cobra a tabela do congelado, e a do frito continua igual", async () => {
    expect((await venda(true)).statusCode).toBe(400);
    // Salvar os preços não liga a venda.
    expect((await salvar()).json().congelado).toBeNull();
    const res = await venda(true);
    expect(res.statusCode).toBe(200);
    expect(res.json().congelado.valorPorUnidade).toBe("0.50");

    const congelado = await pedir("CONGELADO");
    expect(congelado.preparo).toBe("CONGELADO");
    expect(congelado.subtotal.toFixed(2)).toBe("25.00");
    expect((await pedir("CONGELADO", 200)).subtotal.toFixed(2)).toBe("100.00");

    const frito = await pedir();
    expect(frito.preparo).toBe("FRITO");
    expect(frito.subtotal.toFixed(2)).toBe("39.00");
  });

  it("com a venda desligada, não oferece, mas guarda os preços", async () => {
    await salvar();
    await venda(true);
    const res = (await venda(false)).json();
    expect(res.congelado).toBeNull();
    expect(res.congeladoCadastrado.valorPorUnidade).toBe("0.50");
    await expect(pedir("CONGELADO")).rejects.toThrow("congelado");
  });
});
