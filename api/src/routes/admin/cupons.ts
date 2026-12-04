import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { atualizarCupomSchema, criarCupomSchema, cupomAdminRespostaSchema, idCupomSchema } from "../../schemas/cupons.js";
import { atualizarCupom, criarCupom, excluirCupom, listarCupons } from "../../services/cupons.js";

export const adminCuponsRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get("/admin/cupons", { schema: { response: { 200: z.array(cupomAdminRespostaSchema) } } }, async () =>
    listarCupons(),
  );

  app.post(
    "/cupons",
    { schema: { body: criarCupomSchema, response: { 201: cupomAdminRespostaSchema } } },
    async (request, reply) => reply.status(201).send(await criarCupom(request.body)),
  );

  // Ativa, desativa ou muda as datas; código e desconto não mudam depois de criado.
  app.patch(
    "/cupons/:id",
    { schema: { params: idCupomSchema, body: atualizarCupomSchema, response: { 200: cupomAdminRespostaSchema } } },
    async (request) => atualizarCupom(request.params.id, request.body),
  );

  app.delete("/cupons/:id", { schema: { params: idCupomSchema } }, async (request, reply) => {
    await excluirCupom(request.params.id);
    return reply.status(204).send();
  });
};
