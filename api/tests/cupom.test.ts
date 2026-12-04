import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { autenticar, criarApp, encerrar, obterPrisma, salvarConfiguracao } from "./helpers.js";

let app: FastifyInstance;
let restaurarConfiguracao: () => Promise<void>;
const codigosPedidos: string[] = [];
const PREFIXO = `T${Date.now().toString(36).toUpperCase()}`;

const dia = (deslocamento: number) =>
  new Date(Date.now() - 3 * 3600_000 + deslocamento * 86_400_000).toISOString().slice(0, 10);

async function criarCupom(
  sufixo: string,
  dados: { tipo?: "UNICO" | "PERIODO" | "EXCLUSIVO"; tipoDesconto?: "PERCENTUAL" | "VALOR"; valor?: string; descontoMaximo?: string; inicio?: string; fim?: string; ativo?: boolean } = {},
) {
  const codigo = `${PREFIXO}${sufixo}`;
  await (await obterPrisma()).cupom.create({
    data: { codigo, tipo: "UNICO", tipoDesconto: "PERCENTUAL", valor: "10", ...dados },
  });
  return codigo;
}

const validar = (codigo: string, telefone?: string) =>
  app.inject({ method: "POST", url: "/cupom/validar", payload: { codigo, telefone } });

/** Pelo service, para não gastar o rate-limit do POST /pedido. */
async function pedir(cupom: string, telefone = "11912345678") {
  const { criarPedido } = await import("../src/services/pedidos.js");
  const pedido = await criarPedido({
    nomeCliente: "Cliente de Teste",
    telefone,
    quantidade: 30,
    tipoEntrega: "ENTREGA",
    endereco: "Rua das Flores",
    numero: "123",
    bairro: "Centro",
    horarioAgendado: new Date(Date.now() + 2 * 3600_000),
    formaPagamento: "CARTAO",
    precisaTroco: false,
    sabores: [],
    bebidas: [],
    cupom,
  });
  codigosPedidos.push(pedido.codigo);
  return pedido;
}

beforeAll(async () => {
  app = await criarApp();
  restaurarConfiguracao = await salvarConfiguracao();
  await (await obterPrisma()).configuracao.update({
    where: { id: 1 },
    data: {
      estabelecimentoFechado: false,
      horarioAbertura: null,
      horarioFechamento: null,
      diasAtendimento: [0, 1, 2, 3, 4, 5, 6],
      entregaSuspensaEm: null,
      feriasInicio: null,
      feriasFim: null,
    },
  });
});

afterAll(async () => {
  await restaurarConfiguracao();
  const prisma = await obterPrisma();
  await prisma.pedido.deleteMany({ where: { codigo: { in: codigosPedidos } } });
  await prisma.cupom.deleteMany({ where: { codigo: { startsWith: PREFIXO } } });
  await encerrar(app);
});

describe("cupom de desconto", () => {
  it("valida sem diferenciar maiúsculas e minúsculas", async () => {
    const codigo = await criarCupom("A");

    const res = await validar(` ${codigo.toLowerCase()} `);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ codigo, tipoDesconto: "PERCENTUAL", valor: "10.00", descontoMaximo: null });
  });

  it("recusa cupom inexistente, desativado, expirado ou que ainda não começou", async () => {
    const desativado = await criarCupom("B", { ativo: false });
    const expirado = await criarCupom("C", { tipo: "PERIODO", inicio: dia(-5), fim: dia(-1) });
    const futuro = await criarCupom("D", { tipo: "PERIODO", inicio: dia(1), fim: dia(5) });

    for (const codigo of [`${PREFIXO}NADA`, desativado, expirado, futuro]) {
      expect((await validar(codigo)).statusCode).toBe(400);
    }
  });

  it("desconta sobre o valor sem a entrega", async () => {
    const pedido = await pedir(await criarCupom("E"));
    const subtotal = Number(pedido.subtotal);

    expect(Number(pedido.desconto)).toBeCloseTo(subtotal * 0.1, 2);
    expect(Number(pedido.total)).toBeCloseTo(subtotal * 0.9 + Number(pedido.taxaEntrega), 2);
  });

  it("limita o desconto percentual ao máximo em reais", async () => {
    const pedido = await pedir(await criarCupom("MAX", { valor: "50", descontoMaximo: "2.50" }));

    expect(pedido.desconto.toFixed(2)).toBe("2.50");
    expect(Number(pedido.total)).toBeCloseTo(Number(pedido.subtotal) - 2.5 + Number(pedido.taxaEntrega), 2);
  });

  it("desconto em reais maior que o pedido zera só os produtos", async () => {
    const pedido = await pedir(await criarCupom("F", { tipoDesconto: "VALOR", valor: "9999" }));

    expect(pedido.desconto.toFixed(2)).toBe(pedido.subtotal.toFixed(2));
    expect(pedido.total.toFixed(2)).toBe(pedido.taxaEntrega.toFixed(2));
  });

  it("cupom único vale um só pedido, mesmo com pedidos simultâneos", async () => {
    const codigo = await criarCupom("G");

    const resultados = await Promise.allSettled([pedir(codigo, "11911111111"), pedir(codigo, "11922222222")]);

    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await validar(codigo)).json().mensagem).toBe("Este cupom já foi utilizado.");
  });

  it("cupom de uso exclusivo é desativado no primeiro e único uso", async () => {
    const codigo = await criarCupom("X", { tipo: "EXCLUSIVO" });
    const ativo = async () => (await (await obterPrisma()).cupom.findUniqueOrThrow({ where: { codigo } })).ativo;
    expect((await validar(codigo)).statusCode).toBe(200);
    expect(await ativo()).toBe(true);

    const resultados = await Promise.allSettled([pedir(codigo, "11911111111"), pedir(codigo, "11922222222")]);

    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await ativo()).toBe(false);
    expect((await validar(codigo)).json().mensagem).toBe("Este cupom já foi utilizado.");
  });

  it("cupom por período vale uma vez por cliente", async () => {
    const codigo = await criarCupom("H", { tipo: "PERIODO", inicio: dia(0), fim: dia(0) });
    await pedir(codigo, "11911111111");

    await expect(pedir(codigo, "11911111111")).rejects.toThrow("Você já utilizou este cupom.");
    expect((await validar(codigo, "+55 (11) 91111-1111")).statusCode).toBe(400);
    expect((await validar(codigo, "11922222222")).statusCode).toBe(200);
    await expect(pedir(codigo, "11922222222")).resolves.toBeDefined();
  });
});

describe("limpeza automática depois de 30 dias", () => {
  const diasAtras = (n: number) => new Date(Date.now() - n * 86_400_000);
  const existe = async (codigo: string) => (await (await obterPrisma()).cupom.count({ where: { codigo } })) === 1;
  const apagar = async () => (await import("../src/services/cupons.js")).apagarCuponsSemUso();

  it("apaga desativados e expirados antigos e preserva os recentes e os ativos", async () => {
    const desativadoAntigo = await criarCupom("L1", { ativo: false });
    const desativadoRecente = await criarCupom("L2", { ativo: false });
    const expiradoAntigo = await criarCupom("L3", { tipo: "PERIODO", inicio: dia(-120), fim: dia(-32) });
    const expiradoRecente = await criarCupom("L4", { tipo: "PERIODO", inicio: dia(-120), fim: dia(-20) });
    const ativo = await criarCupom("L5");
    const prisma = await obterPrisma();
    await prisma.cupom.update({ where: { codigo: desativadoAntigo }, data: { desativadoEm: diasAtras(31) } });
    await prisma.cupom.update({ where: { codigo: desativadoRecente }, data: { desativadoEm: diasAtras(29) } });

    await apagar();

    expect(await existe(desativadoAntigo)).toBe(false);
    expect(await existe(expiradoAntigo)).toBe(false);
    expect(await existe(desativadoRecente)).toBe(true);
    expect(await existe(expiradoRecente)).toBe(true);
    expect(await existe(ativo)).toBe(true);
  });

  it.each(["UNICO", "EXCLUSIVO"] as const)("apaga cupom %s usado há 30 dias sem perder o desconto do pedido", async (tipo) => {
    const codigo = await criarCupom(`L-${tipo}`, { tipo });
    const { codigo: pedido, desconto } = await pedir(codigo);
    await apagar();
    expect(await existe(codigo)).toBe(true);
    const prisma = await obterPrisma();
    await prisma.pedido.update({ where: { codigo: pedido }, data: { criadoEm: diasAtras(31) } });

    await apagar();

    expect(await existe(codigo)).toBe(false);
    const salvo = await prisma.pedido.findUniqueOrThrow({ where: { codigo: pedido } });
    expect(salvo.cupomCodigo).toBe(codigo);
    expect(salvo.desconto.toFixed(2)).toBe(desconto.toFixed(2));
  });
});

describe("cadastro de cupons (admin)", () => {
  let headers: { authorization: string };
  beforeAll(async () => {
    headers = await autenticar(app);
  });

  const criar = (payload: object) => app.inject({ method: "POST", url: "/cupons", headers, payload });
  const base = { tipo: "UNICO", tipoDesconto: "PERCENTUAL", valor: 10, descontoMaximo: 20 };

  it("exige login", async () => {
    expect((await app.inject({ method: "GET", url: "/admin/cupons" })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/cupons", payload: base })).statusCode).toBe(401);
  });

  it("cadastra em maiúsculas, lista e recusa código repetido", async () => {
    const codigo = `${PREFIXO}NOVO`;

    const res = await criar({ ...base, codigo: codigo.toLowerCase(), inicio: dia(0), fim: dia(1) });

    expect(res.statusCode).toBe(201);
    // Cupom único não guarda período.
    expect(res.json()).toMatchObject({ codigo, valor: "10.00", ativo: true, usos: 0, inicio: null, fim: null });
    const lista = (await app.inject({ method: "GET", url: "/admin/cupons", headers })).json();
    expect(lista.map((c: { codigo: string }) => c.codigo)).toContain(codigo);
    expect((await criar({ ...base, codigo })).statusCode).toBe(409);
  });

  it("recusa dados inválidos", async () => {
    const codigo = `${PREFIXO}RUIM`;
    const invalidos = [
      { ...base, codigo: "com espaço" },
      { ...base, codigo, valor: 0 },
      { ...base, codigo, valor: 101 },
      { ...base, codigo, tipo: "PERIODO" },
      { ...base, codigo, tipo: "PERIODO", inicio: dia(2), fim: dia(1) },
      { ...base, codigo, tipo: "PERIODO", inicio: dia(-3), fim: dia(-1) },
    ];

    for (const payload of invalidos) expect((await criar(payload)).statusCode).toBe(400);
  });

  it("exige desconto máximo no percentual de uso único e por período", async () => {
    const semTeto = { ...base, descontoMaximo: undefined };

    for (const dados of [{}, { tipo: "PERIODO", inicio: dia(0), fim: dia(1) }]) {
      expect((await criar({ ...semTeto, ...dados, codigo: `${PREFIXO}SEMTETO` })).statusCode).toBe(400);
    }
    const exclusivo = await criar({ ...semTeto, tipo: "EXCLUSIVO", codigo: `${PREFIXO}LIVRE` });
    expect(exclusivo.json()).toMatchObject({ descontoMaximo: null });
    // Desconto em reais não tem teto, mesmo se enviado.
    const reais = await criar({ ...base, tipoDesconto: "VALOR", codigo: `${PREFIXO}REAIS` });
    expect(reais.json()).toMatchObject({ descontoMaximo: null });
  });

  it("desativa e exclui cupom sem uso", async () => {
    const { id, codigo } = (await criar({ ...base, codigo: `${PREFIXO}APAGA` })).json();

    const desativado = await app.inject({ method: "PATCH", url: `/cupons/${id}`, headers, payload: { ativo: false } });
    expect(desativado.json().ativo).toBe(false);
    expect((await validar(codigo)).statusCode).toBe(400);

    expect((await app.inject({ method: "DELETE", url: `/cupons/${id}`, headers })).statusCode).toBe(204);
    expect((await app.inject({ method: "DELETE", url: `/cupons/${id}`, headers })).statusCode).toBe(404);
  });

  const editar = (id: number, payload: object) =>
    app.inject({ method: "PATCH", url: `/cupons/${id}`, headers, payload });
  const porPeriodo = async (sufixo: string) =>
    (await criar({ ...base, tipo: "PERIODO", codigo: `${PREFIXO}${sufixo}`, inicio: dia(0), fim: dia(5) })).json();

  it("cupom sem uso muda as duas datas", async () => {
    const { id } = await porPeriodo("EDITA");

    const res = await editar(id, { inicio: dia(1), fim: dia(10) });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ inicio: dia(1), fim: dia(10), ativo: true });
  });

  it("cupom já usado muda só a data final", async () => {
    const { id, codigo } = await porPeriodo("PRORROGA");
    await pedir(codigo);

    expect((await editar(id, { inicio: dia(-1) })).statusCode).toBe(400);
    // Reenviar o mesmo início não conta como mudança.
    const res = await editar(id, { inicio: dia(0), fim: dia(20) });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ inicio: dia(0), fim: dia(20), usos: 1 });
  });

  it("recusa datas inválidas e datas em cupom de uso único", async () => {
    const { id } = await porPeriodo("INVALIDA");
    const unico = (await criar({ ...base, codigo: `${PREFIXO}SEMDATA` })).json();

    expect((await editar(id, { fim: dia(-1) })).statusCode).toBe(400);
    expect((await editar(id, { inicio: dia(6) })).statusCode).toBe(400);
    expect((await editar(id, {})).statusCode).toBe(400);
    expect((await editar(unico.id, { fim: dia(3) })).statusCode).toBe(400);
  });

  it("cupom de uso exclusivo já usado não pode ser reativado", async () => {
    const { id, codigo } = (await criar({ ...base, tipo: "EXCLUSIVO", codigo: `${PREFIXO}PRESENTE` })).json();
    expect((await editar(id, { ativo: false })).statusCode).toBe(200);
    expect((await editar(id, { ativo: true })).statusCode).toBe(200);
    await pedir(codigo);

    expect((await editar(id, { ativo: true })).statusCode).toBe(400);
  });

  it("cupom já usado não pode ser excluído", async () => {
    const { id, codigo } = (await criar({ ...base, codigo: `${PREFIXO}USADO` })).json();
    await pedir(codigo);

    const res = await app.inject({ method: "DELETE", url: `/cupons/${id}`, headers });

    expect(res.statusCode).toBe(409);
  });
});
