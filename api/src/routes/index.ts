import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { adminRoutes } from "./admin/index.js";
import { authRoutes } from "./auth.js";
import { bebidasRoutes } from "./bebidas.js";
import { catalogoRoutes } from "./catalogo.js";
import { cronRoutes } from "./cron.js";
import { cuponsRoutes } from "./cupons.js";
import { healthRoutes } from "./health.js";
import { marcaRoutes } from "./marca.js";
import { pedidosRoutes } from "./pedidos.js";
import { pushRoutes } from "./push.js";

export const routes: FastifyPluginAsyncZod = async (app) => {
  await app.register(healthRoutes);
  await app.register(catalogoRoutes);
  await app.register(marcaRoutes);
  await app.register(bebidasRoutes);
  await app.register(pedidosRoutes);
  await app.register(pushRoutes);
  await app.register(cuponsRoutes);
  await app.register(authRoutes);
  await app.register(cronRoutes);
  await app.register(adminRoutes);
};
