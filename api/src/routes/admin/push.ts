import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { cancelarInscricaoPushSchema, chavePushRespostaSchema, inscricaoPushSchema } from "../../schemas/push.js";
import { configVapid, removerInscricao, salvarInscricao } from "../../services/push.js";

// Avisos de novo pedido no aparelho do lojista (Web Push). Só para o admin logado.
export const adminPushRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get("/admin/push/chave", { schema: { response: { 200: chavePushRespostaSchema } } }, async () => ({
    chavePublica: configVapid()?.publicKey ?? null,
  }));

  // Ativa os avisos neste aparelho (repetir com o mesmo endpoint só atualiza).
  app.post("/admin/push/inscricao", { schema: { body: inscricaoPushSchema } }, async (request, reply) => {
    await salvarInscricao(request.body, request.user.usuario);
    return reply.status(204).send();
  });

  // Desativa os avisos neste aparelho.
  app.post("/admin/push/cancelar", { schema: { body: cancelarInscricaoPushSchema } }, async (request, reply) => {
    await removerInscricao(request.body.endpoint);
    return reply.status(204).send();
  });
};
