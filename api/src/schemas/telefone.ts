import { z } from "zod";

const CELULAR = /^[1-9][1-9]9\d{8}$/;

/** Só dígitos; remove o DDI 55 quando o número veio completo (55 + DDD + 9 dígitos). */
export function normalizarTelefone(valor: string) {
  const digitos = valor.replace(/\D/g, "");
  return digitos.length === 13 && digitos.startsWith("55") ? digitos.slice(2) : digitos;
}

// Celular brasileiro: DDD + 9 + 8 dígitos. O DDI (55) colado junto é removido.
export const telefoneSchema = z
  .string()
  .transform(normalizarTelefone)
  .pipe(z.string().regex(CELULAR, "Informe um celular com DDD + 9 (ex.: (44) 91234-5678). Não inclua o +55 do Brasil."));
