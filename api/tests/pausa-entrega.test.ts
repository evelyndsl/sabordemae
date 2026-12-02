import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DadosFuncionamento } from "../src/services/funcionamento.js";
import { autenticar, criarApp, encerrar, salvarConfiguracao } from "./helpers.js";

// Brasília é UTC-3 o ano todo.
const em = (hora: string, dia = "2026-11-03") => new Date(`${dia}T${hora}:00-03:00`);

const base: DadosFuncionamento = {
  horarioAbertura: null,
  horarioFechamento: null,
  estabelecimentoFechado: false,
  entregaSuspensaEm: "2026-11-03",
  entregaSuspensaDe: null,
  entregaSuspensaAte: "15:00",
  tempoPreparoMaximoMin: 60,
  feriasInicio: null,
  feriasFim: null,
  diasAtendimento: [0, 1, 2, 3, 4, 5, 6],
};

describe("pausa de entrega (regra)", () => {
  // Import dinâmico: só depois de tests/setup.ts apontar para o banco de testes.
  const carregar = () => import("../src/services/funcionamento.js");

  const validar = async (config: DadosFuncionamento, agora: Date, agendado: Date | null = null) => {
    const { validarPedidoNoFuncionamento } = await carregar();
    return () => validarPedidoNoFuncionamento(config, { tipoEntrega: "ENTREGA", horarioAgendado: agendado }, agora);
  };

  it("até as 15h: o fim é exclusivo e depois dele tudo volta ao normal", async () => {
    expect(await validar(base, em("10:00"))).toThrow(/a partir das 15:00/);
    expect(await validar(base, em("10:00"), em("14:59"))).toThrow(/a partir das 15:00/);
    expect(await validar(base, em("10:00"), em("15:00"))).not.toThrow();
    expect(await validar(base, em("15:00"))).not.toThrow();

    const { situacao } = await carregar();
    expect(situacao(base, em("10:00"))).toMatchObject({ entregaHoje: false, pausaEntrega: { de: null, ate: "15:00" } });
    expect(situacao(base, em("15:00"))).toMatchObject({ entregaHoje: true, pausaEntrega: null, entregaImediata: true });
  });

  it("pausa mais tarde: bloqueia o imediato só quando o preparo alcança o início", async () => {
    const config = { ...base, entregaSuspensaDe: "16:00", entregaSuspensaAte: null };
    expect(await validar(config, em("14:59"))).not.toThrow();
    expect(await validar(config, em("15:00"))).toThrow(/só até as 16:00/);
    expect(await validar(config, em("15:30"), em("15:59"))).not.toThrow();
    expect(await validar(config, em("15:30"), em("16:00"))).toThrow(/só até as 16:00/);
  });

  it("vale só no dia marcado", async () => {
    expect(await validar(base, em("10:00", "2026-11-04"))).not.toThrow();
  });
});

describe("PUT /funcionamento com pausa de entrega", () => {
  let app: FastifyInstance;
  let headers: { authorization: string };
  let restaurarConfiguracao: () => Promise<void>;

  const salvar = (extra: object) =>
    app.inject({
      method: "PUT",
      url: "/funcionamento",
      headers,
      payload: { horarioAbertura: null, horarioFechamento: null, estabelecimentoFechado: false, ...extra },
    });

  beforeAll(async () => {
    app = await criarApp();
    headers = await autenticar(app);
    restaurarConfiguracao = await salvarConfiguracao();
  });

  afterAll(async () => {
    await restaurarConfiguracao();
    await encerrar(app);
  });

  it("salva o período e limpa ao religar a entrega", async () => {
    const pausaEntrega = { de: null, ate: "23:59" };
    const res = await salvar({ entregaHoje: false, pausaEntrega });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ entregaHoje: false });

    expect((await salvar({ entregaHoje: true })).json()).toMatchObject({ entregaHoje: true, pausaEntrega: null });
  });

  it("sem período, pausa o dia todo", async () => {
    expect((await salvar({ entregaHoje: false })).json().pausaEntrega).toEqual({ de: null, ate: null });
  });

  it("recusa fim antes do início ou formato inválido", async () => {
    for (const pausaEntrega of [{ de: "14:00", ate: "11:00" }, { de: null, ate: "00:00" }, { de: "9h", ate: null }]) {
      expect((await salvar({ entregaHoje: false, pausaEntrega })).statusCode, JSON.stringify(pausaEntrega)).toBe(400);
    }
  });
});
