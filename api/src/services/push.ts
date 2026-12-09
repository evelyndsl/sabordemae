// web-push 4 é ESM puro e só tem exports nomeados (não existe `import webpush from "web-push"`).
import { sendNotification } from "web-push";
import { env } from "../lib/env.js";
import { prisma } from "../lib/prisma.js";
import { montarAviso } from "./notificacao.js";
import type { PedidoComItens } from "./pedidos.js";

// Aviso de novo pedido por Web Push, para os aparelhos do lojista que ativaram os avisos no painel
// (app do painel instalado no celular ou navegador do computador). Roda junto com o ntfy, sem substituí-lo.
// Como o ntfy, a mensagem não leva dados pessoais do cliente e uma falha nunca atrapalha o pedido.

const TEMPO_LIMITE_MS = 3000;
/** Quanto tempo o serviço de push guarda o aviso se o aparelho estiver desligado ou sem internet. */
const VALIDADE_S = 60 * 60;

export type Inscricao = { endpoint: string; keys: { p256dh: string; auth: string } };
export type AvisoPush = { title: string; body: string; url: string; tag: string };
export type ConfigVapid = { subject: string; publicKey: string; privateKey: string };
/** Envia um aviso; lança erro com `statusCode` quando o serviço de push recusa. Trocável nos testes. */
export type EnviarPush = (inscricao: Inscricao, payload: string, vapid: ConfigVapid) => Promise<unknown>;

const enviarComWebPush: EnviarPush = (inscricao, payload, vapid) =>
  sendNotification(inscricao, payload, {
    vapidDetails: vapid,
    TTL: VALIDADE_S,
    urgency: "high",
    timeout: TEMPO_LIMITE_MS,
  });

/** Chaves VAPID configuradas? Sem elas o push fica desligado (o painel mostra o aviso de indisponível). */
export function configVapid(): ConfigVapid | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  return {
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
    subject: env.VAPID_SUBJECT ?? env.WEB_URL,
  };
}

/** Mesmo texto do ntfy. Ao tocar, abre o pedido no painel (sem login, o site leva para /admin/login). */
export function montarAvisoPush(pedido: PedidoComItens): AvisoPush {
  const { title, message } = montarAviso(pedido);
  return { title, body: message, url: `/admin/pedidos/${pedido.codigo}`, tag: `pedido-${pedido.codigo}` };
}

export async function salvarInscricao(inscricao: Inscricao, usuario: string) {
  const dados = { p256dh: inscricao.keys.p256dh, auth: inscricao.keys.auth, usuario };
  await prisma.inscricaoPush.upsert({
    where: { endpoint: inscricao.endpoint },
    create: { endpoint: inscricao.endpoint, ...dados },
    update: dados,
  });
}

export async function removerInscricao(endpoint: string) {
  await prisma.inscricaoPush.deleteMany({ where: { endpoint } });
}

const statusDoErro = (err: unknown) =>
  typeof err === "object" && err !== null && "statusCode" in err && typeof err.statusCode === "number"
    ? err.statusCode
    : undefined;

/**
 * Envia o aviso para todos os aparelhos inscritos. Aparelho que não existe mais (404/410: app desinstalado,
 * permissão retirada) é removido. Devolve quantos receberam; nunca lança erro.
 */
export async function enviarPushParaTodos(
  aviso: AvisoPush,
  vapid: ConfigVapid,
  enviar: EnviarPush = enviarComWebPush,
) {
  try {
    const inscricoes = await prisma.inscricaoPush.findMany();
    const payload = JSON.stringify(aviso);

    const resultados = await Promise.all(
      inscricoes.map(async ({ endpoint, p256dh, auth }) => {
        try {
          await enviar({ endpoint, keys: { p256dh, auth } }, payload, vapid);
          return true;
        } catch (err) {
          const status = statusDoErro(err);
          if (status === 404 || status === 410) await removerInscricao(endpoint);
          else console.error(`Push recusado (${status ?? "sem resposta"}) ao avisar ${aviso.tag}.`);
          return false;
        }
      }),
    );
    return resultados.filter(Boolean).length;
  } catch (err) {
    console.error("Não foi possível enviar os avisos por push:", err instanceof Error ? err.message : err);
    return 0;
  }
}

/** Avisa os aparelhos do lojista sobre um novo pedido. Sem chaves VAPID, ou nos testes, não faz nada. */
export async function notificarNovoPedidoPush(pedido: PedidoComItens) {
  const vapid = configVapid();
  if (!vapid || env.NODE_ENV === "test") return 0;
  return enviarPushParaTodos(montarAvisoPush(pedido), vapid);
}
