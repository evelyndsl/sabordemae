import { z } from "zod";
import { TipoCupom, TipoDesconto } from "../generated/prisma/enums.js";
import { telefoneSchema } from "./telefone.js";

// O código não diferencia maiúsculas de minúsculas (é gravado em maiúsculas).
export const codigoCupomSchema = z
  .string()
  .trim()
  .min(1, "Informe o código do cupom.")
  .max(30, "O código do cupom tem no máximo 30 caracteres.")
  .transform((v) => v.toUpperCase());

export const validarCupomSchema = z.object({
  codigo: codigoCupomSchema,
  telefone: telefoneSchema.optional(),
});

export const cupomRespostaSchema = z.object({
  codigo: z.string(),
  tipoDesconto: z.enum(TipoDesconto),
  // PERCENTUAL: "10.00" = 10%. VALOR: reais.
  valor: z.string(),
  // Teto do desconto percentual, em reais (null = sem teto).
  descontoMaximo: z.string().nullable(),
});

// Cadastro no painel.
export const criarCupomSchema = z
  .object({
    codigo: codigoCupomSchema.pipe(
      z.string().regex(/^[A-Z0-9_-]{3,30}$/, 'O código precisa ter de 3 a 30 caracteres: letras sem acento, números, "-" ou "_".'),
    ),
    tipo: z.enum(TipoCupom),
    tipoDesconto: z.enum(TipoDesconto),
    valor: z
      .number()
      .gt(0, "O desconto deve ser maior que zero.")
      .max(10000, "O desconto deve ser de no máximo R$ 10.000,00.")
      .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Use no máximo 2 casas decimais."),
    // Só desconto percentual: teto em reais. Obrigatório em uso único e por período.
    descontoMaximo: z
      .number()
      .gt(0, "O desconto máximo deve ser maior que zero.")
      .max(10000, "O desconto máximo é de R$ 10.000,00.")
      .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Use no máximo 2 casas decimais.")
      .optional(),
    // Só cupons por período (AAAA-MM-DD, inclusive).
    inicio: z.iso.date().optional(),
    fim: z.iso.date().optional(),
  })
  .superRefine((cupom, ctx) => {
    if (cupom.tipoDesconto === TipoDesconto.PERCENTUAL && cupom.valor > 100) {
      ctx.addIssue({ code: "custom", path: ["valor"], message: "O percentual deve ser de no máximo 100." });
    }
    if (cupom.tipoDesconto === TipoDesconto.PERCENTUAL && cupom.tipo !== TipoCupom.EXCLUSIVO && cupom.descontoMaximo === undefined) {
      ctx.addIssue({ code: "custom", path: ["descontoMaximo"], message: "Informe o desconto máximo em reais." });
    }
    if (cupom.tipo !== TipoCupom.PERIODO) return;
    if (!cupom.inicio || !cupom.fim) {
      ctx.addIssue({ code: "custom", path: ["fim"], message: "Informe o primeiro e o último dia de validade." });
    } else if (cupom.fim < cupom.inicio) {
      ctx.addIssue({ code: "custom", path: ["fim"], message: "O último dia não pode ser antes do primeiro." });
    }
  });

export type CriarCupomInput = z.infer<typeof criarCupomSchema>;

// Depois de criado, só mudam a chave e as datas dos cupons por período.
export const atualizarCupomSchema = z
  .object({ ativo: z.boolean().optional(), inicio: z.iso.date().optional(), fim: z.iso.date().optional() })
  .refine((c) => c.ativo !== undefined || c.inicio !== undefined || c.fim !== undefined, {
    message: "Informe ao menos um campo para alterar.",
  });

export type AtualizarCupomInput = z.infer<typeof atualizarCupomSchema>;

export const idCupomSchema = z.object({ id: z.coerce.number().int().positive() });

export const cupomAdminRespostaSchema = cupomRespostaSchema.extend({
  id: z.number(),
  tipo: z.enum(TipoCupom),
  inicio: z.string().nullable(),
  fim: z.string().nullable(),
  ativo: z.boolean(),
  // Pedidos que usaram o cupom.
  usos: z.number(),
});
