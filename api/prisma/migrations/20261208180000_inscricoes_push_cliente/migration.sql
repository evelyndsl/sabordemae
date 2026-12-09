-- Aparelhos do cliente inscritos para receber os avisos de um pedido por Web Push
CREATE TABLE "InscricaoPushCliente" (
    "id" SERIAL NOT NULL,
    "pedidoId" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" VARCHAR(200) NOT NULL,
    "auth" VARCHAR(100) NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InscricaoPushCliente_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InscricaoPushCliente_pedidoId_endpoint_key" ON "InscricaoPushCliente"("pedidoId", "endpoint");
CREATE INDEX "InscricaoPushCliente_endpoint_idx" ON "InscricaoPushCliente"("endpoint");

ALTER TABLE "InscricaoPushCliente" ADD CONSTRAINT "InscricaoPushCliente_pedidoId_fkey"
    FOREIGN KEY ("pedidoId") REFERENCES "Pedido"("id") ON DELETE CASCADE ON UPDATE CASCADE;
