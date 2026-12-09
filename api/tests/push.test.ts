import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { autenticar, criarApp, criarPedidoDireto, encerrar, obterPrisma } from "./helpers.js";

let app: FastifyInstance;
let auth: { authorization: string };
const codigosCriados: string[] = [];
const PREFIXO = `https://push.teste/${Date.now().toString(36)}`;
const endpoint = (sufixo: string) => `${PREFIXO}/${sufixo}`;
const inscricao = (sufixo: string) => ({ endpoint: endpoint(sufixo), keys: { p256dh: "chave-p256dh", auth: "chave-auth" } });
const VAPID = { subject: "mailto:teste@exemplo.com", publicKey: "publica", privateKey: "privada" };

const inscricoesDoTeste = async () =>
  (await obterPrisma()).inscricaoPush.findMany({ where: { endpoint: { startsWith: PREFIXO } }, orderBy: { endpoint: "asc" } });

beforeAll(async () => {
  app = await criarApp();
  auth = await autenticar(app);
});

afterEach(async () => {
  await (await obterPrisma()).inscricaoPush.deleteMany({ where: { endpoint: { startsWith: PREFIXO } } });
});

afterAll(async () => {
  await (await obterPrisma()).pedido.deleteMany({ where: { codigo: { in: codigosCriados } } });
  await encerrar(app);
});

describe("rotas de push do painel", () => {
  it("exigem login", async () => {
    const chave = await app.inject({ method: "GET", url: "/admin/push/chave" });
    const ativar = await app.inject({ method: "POST", url: "/admin/push/inscricao", payload: inscricao("a") });
    const cancelar = await app.inject({ method: "POST", url: "/admin/push/cancelar", payload: { endpoint: endpoint("a") } });
    expect([chave.statusCode, ativar.statusCode, cancelar.statusCode]).toEqual([401, 401, 401]);
  });

  it("devolve a chave pública (ou null quando o push não está configurado)", async () => {
    const { env } = await import("../src/lib/env.js");
    const res = await app.inject({ method: "GET", url: "/admin/push/chave", headers: auth });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ chavePublica: env.VAPID_PRIVATE_KEY ? (env.VAPID_PUBLIC_KEY ?? null) : null });
  });

  it("ativa, atualiza sem duplicar e cancela a inscrição do aparelho", async () => {
    const ativar = (keys = inscricao("a").keys) =>
      app.inject({ method: "POST", url: "/admin/push/inscricao", headers: auth, payload: { ...inscricao("a"), keys } });

    expect((await ativar()).statusCode).toBe(204);
    expect((await ativar({ p256dh: "nova-p256dh", auth: "nova-auth" })).statusCode).toBe(204);

    const salvas = await inscricoesDoTeste();
    expect(salvas).toHaveLength(1);
    expect(salvas[0]).toMatchObject({ p256dh: "nova-p256dh", auth: "nova-auth", usuario: expect.any(String) });

    const cancelar = await app.inject({
      method: "POST",
      url: "/admin/push/cancelar",
      headers: auth,
      payload: { endpoint: endpoint("a") },
    });
    expect(cancelar.statusCode).toBe(204);
    expect(await inscricoesDoTeste()).toHaveLength(0);
  });

  it("recusa endereço que não é https", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/admin/push/inscricao",
      headers: auth,
      payload: { ...inscricao("a"), endpoint: "http://push.teste/x" },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("envio do aviso de novo pedido", () => {
  it("monta o aviso com o mesmo texto do ntfy e abre o pedido no painel", async () => {
    const { montarAvisoPush } = await import("../src/services/push.js");
    const pedido = await criarPedidoDireto({ quantidade: 30, tipoEntrega: "RETIRADA" });
    codigosCriados.push(pedido.codigo);

    const aviso = montarAvisoPush(pedido);
    expect(aviso.title).toContain(pedido.codigo);
    expect(aviso.body).toContain("30 un.");
    expect(aviso.body).toContain("Retirada");
    expect(aviso.url).toBe(`/admin/pedidos/${pedido.codigo}`);
    expect(aviso.body).not.toContain("Cliente de Teste"); // sem dados pessoais
  });

  it("envia para todos os aparelhos e remove os que não existem mais", async () => {
    const prisma = await obterPrisma();
    const { enviarPushParaTodos } = await import("../src/services/push.js");
    for (const s of ["ok", "expirado", "instavel"]) {
      const { endpoint: e, keys } = inscricao(s);
      await prisma.inscricaoPush.create({ data: { endpoint: e, ...keys, usuario: "teste" } });
    }

    const enviados: string[] = [];
    const recebidos = await enviarPushParaTodos(
      { title: "t", body: "b", url: "/admin/dashboard", tag: "x" },
      VAPID,
      async (insc, payload) => {
        if (!insc.endpoint.startsWith(PREFIXO)) return; // aparelhos de fora do teste
        if (insc.endpoint.endsWith("/expirado")) throw Object.assign(new Error("gone"), { statusCode: 410 });
        if (insc.endpoint.endsWith("/instavel")) throw Object.assign(new Error("erro"), { statusCode: 500 });
        enviados.push(insc.endpoint);
        expect(JSON.parse(payload)).toMatchObject({ title: "t", url: "/admin/dashboard" });
      },
    );

    expect(enviados).toEqual([endpoint("ok")]);
    expect(recebidos).toBeGreaterThanOrEqual(1);
    // O expirado sai; o que falhou por instabilidade fica para o próximo pedido.
    expect((await inscricoesDoTeste()).map((i) => i.endpoint)).toEqual([endpoint("instavel"), endpoint("ok")]);
  });

  it("nos testes (ou sem chaves VAPID) não envia nada", async () => {
    const { notificarNovoPedidoPush } = await import("../src/services/push.js");
    const pedido = await criarPedidoDireto({ quantidade: 30, tipoEntrega: "RETIRADA" });
    codigosCriados.push(pedido.codigo);
    expect(await notificarNovoPedidoPush(pedido)).toBe(0);
  });
});
