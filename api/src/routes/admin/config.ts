import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import {
  atualizarEnderecoRetiradaSchema,
  atualizarFeriasSchema,
  atualizarFuncionamentoSchema,
  atualizarPixSchema,
  atualizarTaxasEntregaSchema,
  atualizarTempoPreparoSchema,
  atualizarValoresSchema,
  avisoReajusteSchema,
  vendaCongeladoSchema,
  programarValoresSchema,
  reajusteParamsSchema,
  funcionamentoRespostaSchema,
  pixRespostaSchema,
  taxasEntregaRespostaSchema,
  tempoPreparoRespostaSchema,
  valoresRespostaSchema,
} from "../../schemas/catalogo.js";
import {
  atualizarPix,
  atualizarTaxasEntrega,
  atualizarTempoPreparo,
  atualizarValores,
  atualizarValoresCongelado,
  cancelarReajuste,
  definirAvisoReajuste,
  programarValores,
  definirVendaCongelado,
} from "../../services/catalogo.js";
import {
  atualizarEnderecoRetirada,
  atualizarFerias,
  atualizarFuncionamento,
} from "../../services/funcionamento.js";

export const adminConfigRoutes: FastifyPluginAsyncZod = async (app) => {
  app.put(
    "/tempo-preparo",
    {
      schema: {
        body: atualizarTempoPreparoSchema,
        response: { 200: tempoPreparoRespostaSchema },
      },
    },
    async (request) => atualizarTempoPreparo(request.body),
  );

  app.put(
    "/taxa-entrega",
    {
      schema: {
        body: atualizarTaxasEntregaSchema,
        response: { 200: taxasEntregaRespostaSchema },
      },
    },
    async (request) => atualizarTaxasEntrega(request.body),
  );

  app.put(
    "/funcionamento",
    {
      schema: {
        body: atualizarFuncionamentoSchema,
        response: { 200: funcionamentoRespostaSchema },
      },
    },
    async (request) => atualizarFuncionamento(request.body),
  );

  app.put(
    "/ferias",
    {
      schema: {
        body: atualizarFeriasSchema,
        response: { 200: funcionamentoRespostaSchema },
      },
    },
    async (request) => atualizarFerias(request.body),
  );

  app.put(
    "/endereco-retirada",
    {
      schema: {
        body: atualizarEnderecoRetiradaSchema,
        response: { 200: funcionamentoRespostaSchema },
      },
    },
    async (request) => atualizarEnderecoRetirada(request.body.enderecoRetirada),
  );

  app.put(
    "/pix",
    { schema: { body: atualizarPixSchema, response: { 200: pixRespostaSchema } } },
    async (request) => atualizarPix(request.body),
  );

  app.put(
    "/valores",
    { schema: { body: atualizarValoresSchema, response: { 200: valoresRespostaSchema } } },
    async (request) => atualizarValores(request.body),
  );

  app.put(
    "/valores/programados",
    { schema: { body: programarValoresSchema, response: { 200: valoresRespostaSchema } } },
    async (request) => programarValores(request.body),
  );

  app.delete(
    "/valores/programados/:aPartirDe",
    { schema: { params: reajusteParamsSchema, response: { 200: valoresRespostaSchema } } },
    async (request) => cancelarReajuste(request.params.aPartirDe),
  );

  app.put(
    "/valores/congelado",
    { schema: { body: atualizarValoresSchema, response: { 200: valoresRespostaSchema } } },
    async (request) => atualizarValoresCongelado(request.body),
  );

  app.put(
    "/valores/congelado/venda",
    { schema: { body: vendaCongeladoSchema, response: { 200: valoresRespostaSchema } } },
    async (request) => definirVendaCongelado(request.body.ativa),
  );

  app.put(
    "/valores/aviso-reajuste",
    { schema: { body: avisoReajusteSchema, response: { 200: valoresRespostaSchema } } },
    async (request) => definirAvisoReajuste(request.body.ativo),
  );
};
