import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { autenticar, criarApp, criarPedidoDireto, encerrar, obterPrisma } from "./helpers.js";

let app: FastifyInstance;
let auth: { authorization: string };
const codigosCriados: string[] = [];
const PREFIXO = `https://fcm.googleapis.com/teste/${Date.now().toString(36)}`;
const inscricao = (sufixo: string) => ({
  endpoint: `${PREFIXO}/${sufixo}`,
  keys: { p256dh: "chave-p256dh", auth: "chave-auth" },
});
const VAPID = { subject: "mailto:teste@exemplo.com", publicKey: "publica", privateKey: "privada" };

async function novoPedido() {
  const pedido = await criarPedidoDireto({ quantidade: 30, tipoEntrega: "RETIRADA" });
  codigosCriados.push(pedido.codigo);
  return pedido;
}

const inscrever = (codigo: string, payload: object) =>
  app.inject({ method: "POST", url: `/pedido/${codigo}/push`, payload });

const aparelhosDo = async (codigo: string) =>
  (
    await (await obterPrisma()).inscricaoPushCliente.findMany({ where: { pedido: { codigo } }, orderBy: { endpoint: "asc" } })
  ).map((i) => i.endpoint);

beforeAll(async () => {
  app = await criarApp();
  auth = await autenticar(app);
});

afterAll(async () => {
  await (await obterPrisma()).pedido.deleteMany({ where: { codigo: { in: codigosCriados } } });
  await encerrar(app);
});

describe("inscrição do cliente", () => {
  it("liga o aparelho ao pedido sem login e sem duplicar", async () => {
    const { codigo } = await novoPedido();
    expect((await inscrever(codigo, inscricao("a"))).statusCode).toBe(204);
    expect((await inscrever(codigo, inscricao("a"))).statusCode).toBe(204);
    expect(await aparelhosDo(codigo)).toEqual([inscricao("a").endpoint]);
  });

  it("não vira inscrição do painel", async () => {
    const { codigo } = await novoPedido();
    await inscrever(codigo, inscricao("painel"));
    const doPainel = await (await obterPrisma()).inscricaoPush.count({ where: { endpoint: { startsWith: PREFIXO } } });
    expect(doPainel).toBe(0);
  });

  it("recusa pedido inexistente e endereço que não é de um serviço de push", async () => {
    const { codigo } = await novoPedido();
    expect((await inscrever("ZZZZZZZZ", inscricao("a"))).statusCode).toBe(404);
    for (const endpoint of ["https://exemplo.com/x", "https://fcm.googleapis.com.exemplo.com/x", "http://fcm.googleapis.com/x"]) {
      expect((await inscrever(codigo, { ...inscricao("a"), endpoint })).statusCode).toBe(400);
    }
  });

  it("limita a quantidade de aparelhos por pedido", async () => {
    const { MAX_APARELHOS_POR_PEDIDO } = await import("../src/services/push.js");
    const { codigo } = await novoPedido();
    for (let i = 0; i < MAX_APARELHOS_POR_PEDIDO; i++) await inscrever(codigo, inscricao(`limite-${i}`));
    expect((await inscrever(codigo, inscricao("a-mais"))).statusCode).toBeGreaterThanOrEqual(400);
    expect(await aparelhosDo(codigo)).toHaveLength(MAX_APARELHOS_POR_PEDIDO);
  });

  it("cancela o aparelho em todos os pedidos", async () => {
    const [um, dois] = [await novoPedido(), await novoPedido()];
    await inscrever(um.codigo, inscricao("sair"));
    await inscrever(dois.codigo, inscricao("sair"));

    const res = await app.inject({ method: "POST", url: "/push/cancelar", payload: { endpoint: inscricao("sair").endpoint } });
    expect(res.statusCode).toBe(204);
    expect([...(await aparelhosDo(um.codigo)), ...(await aparelhosDo(dois.codigo))]).toEqual([]);
  });

  it("apaga as inscrições quando o pedido é finalizado e não aceita novas", async () => {
    const { codigo } = await novoPedido();
    await inscrever(codigo, inscricao("fim"));

    const res = await app.inject({
      method: "PUT",
      url: `/pedido/${codigo}/status`,
      headers: auth,
      payload: { status: "FINALIZADO" },
    });
    expect(res.statusCode).toBe(200);
    expect(await aparelhosDo(codigo)).toEqual([]);

    expect((await inscrever(codigo, inscricao("tarde"))).statusCode).toBe(204);
    expect(await aparelhosDo(codigo)).toEqual([]);
  });
});

describe("aviso para o cliente", () => {
  it("avisa só nas etapas escolhidas e abre o acompanhamento", async () => {
    const { montarAvisoStatus, montarAvisoPrevisao } = await import("../src/services/push.js");
    const codigo = "ABCD2345";

    for (const status of ["PAGAMENTO_APROVADO", "EM_PRODUCAO", "EM_ROTA_ENTREGA", "PRONTO_RETIRADA"] as const) {
      expect(montarAvisoStatus({ codigo, status })).toMatchObject({ url: `/pedido/${codigo}` });
    }
    for (const status of ["PEDIDO_RECEBIDO", "AGUARDANDO_PAGAMENTO", "AGUARDANDO", "FINALIZADO"] as const) {
      expect(montarAvisoStatus({ codigo, status })).toBeNull();
    }
    // 17:30 UTC = 14:30 em Brasília.
    expect(montarAvisoPrevisao(codigo, new Date("2026-12-08T17:30:00Z")).body).toContain("14:30");
  });

  it("envia só aos aparelhos daquele pedido e remove os que não existem mais", async () => {
    const { enviarPushDoPedido } = await import("../src/services/push.js");
    const [meu, outro] = [await novoPedido(), await novoPedido()];
    await inscrever(meu.codigo, inscricao("ok"));
    await inscrever(meu.codigo, inscricao("sumiu"));
    await inscrever(outro.codigo, inscricao("de-outro"));

    const enviados: string[] = [];
    const recebidos = await enviarPushDoPedido(
      meu.codigo,
      { title: "t", body: "b", url: "/pedido", tag: "x" },
      VAPID,
      async (insc) => {
        if (insc.endpoint.endsWith("/sumiu")) throw Object.assign(new Error("gone"), { statusCode: 410 });
        enviados.push(insc.endpoint);
      },
    );

    expect(recebidos).toBe(1);
    expect(enviados).toEqual([inscricao("ok").endpoint]);
    expect(await aparelhosDo(meu.codigo)).toEqual([inscricao("ok").endpoint]);
    expect(await aparelhosDo(outro.codigo)).toEqual([inscricao("de-outro").endpoint]);
  });
});
