import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { cancelarInscricaoPushSchema, chavePushRespostaSchema, inscricaoClienteSchema } from "../schemas/push.js";
import { configVapid, removerInscricaoCliente, salvarInscricaoCliente } from "../services/push.js";

const limite = { rateLimit: { max: 30, timeWindow: "1 minute" } };

// Avisos de andamento do pedido no app do cliente (Web Push). Públicas, como o acompanhamento:
// quem tem o código do pedido pode pedir os avisos dele.
export const pushRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get("/push/chave", { schema: { response: { 200: chavePushRespostaSchema } } }, async () => ({
    chavePublica: configVapid()?.publicKey ?? null,
  }));

  app.post(
    "/pedido/:codigo/push",
    {
      config: limite,
      schema: {
        params: z.object({ codigo: z.string().length(8).transform((v) => v.toUpperCase()) }),
        body: inscricaoClienteSchema,
      },
    },
    async (request, reply) => {
      await salvarInscricaoCliente(request.params.codigo, request.body);
      return reply.status(204).send();
    },
  );

  // Desativa os avisos do cliente neste aparelho (em todos os pedidos).
  app.post("/push/cancelar", { config: limite, schema: { body: cancelarInscricaoPushSchema } }, async (request, reply) => {
    await removerInscricaoCliente(request.body.endpoint);
    return reply.status(204).send();
  });
};
