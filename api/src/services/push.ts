// web-push 4 é ESM puro e só tem exports nomeados (não existe `import webpush from "web-push"`).
import { sendNotification } from "web-push";
import { env } from "../lib/env.js";
import { StatusPedido } from "../generated/prisma/enums.js";
import { NaoEncontradoError, RegraDeNegocioError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { montarAviso } from "./notificacao.js";
import type { PedidoComItens } from "./pedidos.js";

// Avisos por Web Push, para dois públicos com inscrições separadas:
// - lojista: aviso de novo pedido nos aparelhos que ativaram no painel (roda junto com o ntfy);
// - cliente: aviso de andamento do próprio pedido, no app instalado.
// Nenhuma mensagem leva dados pessoais e uma falha de envio nunca atrapalha o pedido.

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

type InscricaoSalva = { endpoint: string; p256dh: string; auth: string };

/**
 * Envia o aviso para os aparelhos informados. Aparelho que não existe mais (404/410: app desinstalado,
 * permissão retirada) é entregue a `remover`. Devolve quantos receberam.
 */
async function enviarPara(
  inscricoes: InscricaoSalva[],
  aviso: AvisoPush,
  vapid: ConfigVapid,
  enviar: EnviarPush,
  remover: (endpoint: string) => Promise<unknown>,
) {
  const payload = JSON.stringify(aviso);
  const resultados = await Promise.all(
    inscricoes.map(async ({ endpoint, p256dh, auth }) => {
      try {
        await enviar({ endpoint, keys: { p256dh, auth } }, payload, vapid);
        return true;
      } catch (err) {
        const status = statusDoErro(err);
        if (status === 404 || status === 410) await remover(endpoint);
        else console.error(`Push recusado (${status ?? "sem resposta"}) ao avisar ${aviso.tag}.`);
        return false;
      }
    }),
  );
  return resultados.filter(Boolean).length;
}

const registrarFalha = (err: unknown) => {
  console.error("Não foi possível enviar os avisos por push:", err instanceof Error ? err.message : err);
  return 0;
};

/** Envia o aviso para todos os aparelhos do lojista. Nunca lança erro. */
export async function enviarPushParaTodos(
  aviso: AvisoPush,
  vapid: ConfigVapid,
  enviar: EnviarPush = enviarComWebPush,
) {
  try {
    const inscricoes = await prisma.inscricaoPush.findMany();
    return await enviarPara(inscricoes, aviso, vapid, enviar, removerInscricao);
  } catch (err) {
    return registrarFalha(err);
  }
}

/** Avisa os aparelhos do lojista sobre um novo pedido. Sem chaves VAPID, ou nos testes, não faz nada. */
export async function notificarNovoPedidoPush(pedido: PedidoComItens) {
  const vapid = configVapid();
  if (!vapid || env.NODE_ENV === "test") return 0;
  return enviarPushParaTodos(montarAvisoPush(pedido), vapid);
}

// ----- Avisos para o cliente -----

/** Um pedido não precisa de mais aparelhos que isso; evita que a rota pública seja usada para encher o banco. */
export const MAX_APARELHOS_POR_PEDIDO = 5;

/** Liga o aparelho do cliente a um pedido (repetir só atualiza). Pedido finalizado não guarda nada. */
export async function salvarInscricaoCliente(codigo: string, { endpoint, keys }: Inscricao) {
  const pedido = await prisma.pedido.findUnique({ where: { codigo }, select: { id: true, status: true } });
  if (!pedido) throw new NaoEncontradoError("Pedido não encontrado.");
  if (pedido.status === StatusPedido.FINALIZADO) return;

  const outros = await prisma.inscricaoPushCliente.count({ where: { pedidoId: pedido.id, endpoint: { not: endpoint } } });
  if (outros >= MAX_APARELHOS_POR_PEDIDO) {
    throw new RegraDeNegocioError("Este pedido já tem avisos ativados em muitos aparelhos.");
  }

  const dados = { p256dh: keys.p256dh, auth: keys.auth };
  await prisma.inscricaoPushCliente.upsert({
    where: { pedidoId_endpoint: { pedidoId: pedido.id, endpoint } },
    create: { pedidoId: pedido.id, endpoint, ...dados },
    update: dados,
  });
}

/** Desliga o aparelho do cliente de todos os pedidos. */
export async function removerInscricaoCliente(endpoint: string) {
  await prisma.inscricaoPushCliente.deleteMany({ where: { endpoint } });
}

/** Pedido finalizado não gera mais avisos: as inscrições dele são apagadas. */
export async function limparInscricoesDeFinalizados() {
  await prisma.inscricaoPushCliente.deleteMany({ where: { pedido: { status: StatusPedido.FINALIZADO } } });
}

type PedidoDoAviso = Pick<PedidoComItens, "codigo" | "status">;

const TEXTOS_STATUS: Partial<Record<StatusPedido, string>> = {
  PAGAMENTO_APROVADO: "Pagamento aprovado.",
  EM_PRODUCAO: "Seu pedido está sendo preparado.",
  EM_ROTA_ENTREGA: "Seu pedido saiu para entrega.",
  PRONTO_RETIRADA: "Seu pedido está pronto para retirada.",
};

const avisoCliente = (codigo: string, body: string, assunto: string): AvisoPush => ({
  title: `Pedido ${codigo}`,
  body,
  url: `/pedido/${codigo}`,
  // Um por assunto: um aviso novo não substitui o anterior sem tocar.
  tag: `meu-pedido-${codigo}-${assunto}`,
});

/** Aviso da etapa atual do pedido; null = etapa que não avisa o cliente. */
export function montarAvisoStatus({ codigo, status }: PedidoDoAviso): AvisoPush | null {
  const texto = TEXTOS_STATUS[status];
  return texto ? avisoCliente(codigo, texto, status) : null;
}

export function montarAvisoPrevisao(codigo: string, previsaoEm: Date): AvisoPush {
  const hora = previsaoEm.toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });
  return avisoCliente(codigo, `Previsão de ficar pronto: ${hora}.`, "previsao");
}

/** Envia o aviso para os aparelhos do cliente ligados a este pedido. Nunca lança erro. */
export async function enviarPushDoPedido(
  codigo: string,
  aviso: AvisoPush,
  vapid: ConfigVapid,
  enviar: EnviarPush = enviarComWebPush,
) {
  try {
    const inscricoes = await prisma.inscricaoPushCliente.findMany({ where: { pedido: { codigo } } });
    return await enviarPara(inscricoes, aviso, vapid, enviar, removerInscricaoCliente);
  } catch (err) {
    return registrarFalha(err);
  }
}

/** Sem aviso, sem chaves VAPID ou nos testes, não faz nada. */
export async function notificarCliente(codigo: string, aviso: AvisoPush | null) {
  const vapid = configVapid();
  if (!aviso || !vapid || env.NODE_ENV === "test") return 0;
  return enviarPushDoPedido(codigo, aviso, vapid);
}
