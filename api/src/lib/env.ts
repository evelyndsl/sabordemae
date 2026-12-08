import "dotenv/config";
import { z } from "zod";

// Variável presente mas vazia (ex.: "VAPID_SUBJECT=" copiado do .env.example) conta como não configurada.
const opcional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3333),
  WEB_URL: z.url().default("http://localhost:5173"),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, "Use pelo menos 32 caracteres."),
  // Protege /cron/*: a Vercel Cron envia "Authorization: Bearer <CRON_SECRET>". Sem ela, a rota fica desligada.
  CRON_SECRET: z.string().min(16).optional(),
  // Web Push (aviso de novo pedido no app do painel). Sem as duas chaves, o push fica desligado.
  // Gere com: npx web-push generate-vapid-keys
  VAPID_PUBLIC_KEY: opcional(z.string().trim()),
  VAPID_PRIVATE_KEY: opcional(z.string().trim()),
  // Contato do responsável exigido pelos serviços de push (mailto: ou https:).
  VAPID_SUBJECT: opcional(z.string().trim().regex(/^(mailto:|https:)/, "Use mailto:... ou https://...")),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Variáveis de ambiente inválidas:", z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
