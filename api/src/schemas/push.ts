import { z } from "zod";

// Formato de PushSubscription.toJSON() do navegador. Os serviços de push (Apple, Google, Mozilla) usam https.
const endpointSchema = z
  .url({ protocol: /^https$/, error: "Endereço de push inválido." })
  .max(1000, "Endereço de push inválido.");

export const inscricaoPushSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({
    p256dh: z.string().trim().min(1).max(200),
    auth: z.string().trim().min(1).max(100),
  }),
});

export const cancelarInscricaoPushSchema = z.object({ endpoint: endpointSchema });

// A rota do cliente é pública: só aceita os serviços de push dos navegadores, para a API
// não ser usada para fazer requisições a endereços quaisquer.
const SERVICOS_DE_PUSH = /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

export const inscricaoClienteSchema = inscricaoPushSchema.extend({
  endpoint: endpointSchema.refine(
    (v) => URL.canParse(v) && SERVICOS_DE_PUSH.test(new URL(v).hostname),
    "Endereço de push inválido.",
  ),
});

/** Chave pública VAPID; null = push não configurado na API. */
export const chavePushRespostaSchema = z.object({ chavePublica: z.string().nullable() });
