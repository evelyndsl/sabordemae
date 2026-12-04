import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { cupomRespostaSchema, validarCupomSchema } from "../schemas/cupons.js";
import { validarCupom } from "../services/cupons.js";

export const cuponsRoutes: FastifyPluginAsyncZod = async (app) => {
  // Confere o cupom antes de enviar o pedido (não consome o uso). O limite dificulta adivinhar códigos.
  app.post(
    "/cupom/validar",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { body: validarCupomSchema, response: { 200: cupomRespostaSchema } },
    },
    async (request) => {
      const cupom = await validarCupom(request.body.codigo, request.body.telefone);
      return {
        codigo: cupom.codigo,
        tipoDesconto: cupom.tipoDesconto,
        valor: cupom.valor.toFixed(2),
        descontoMaximo: cupom.descontoMaximo?.toFixed(2) ?? null,
      };
    },
  );
};
