-- Cupons de desconto
CREATE TYPE "TipoCupom" AS ENUM ('UNICO', 'PERIODO');
CREATE TYPE "TipoDesconto" AS ENUM ('PERCENTUAL', 'VALOR');

CREATE TABLE "Cupom" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(30) NOT NULL,
    "tipo" "TipoCupom" NOT NULL,
    "tipoDesconto" "TipoDesconto" NOT NULL,
    "valor" DECIMAL(10,2) NOT NULL,
    "inicio" VARCHAR(10),
    "fim" VARCHAR(10),
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cupom_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Cupom_codigo_key" ON "Cupom"("codigo");

-- Cupom usado no pedido
ALTER TABLE "Pedido" ADD COLUMN "cupomId" INTEGER;
ALTER TABLE "Pedido" ADD COLUMN "cupomCodigo" VARCHAR(30);
ALTER TABLE "Pedido" ADD COLUMN "cupomUso" VARCHAR(40);
ALTER TABLE "Pedido" ADD COLUMN "desconto" DECIMAL(10,2) NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX "Pedido_cupomUso_key" ON "Pedido"("cupomUso");

ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_cupomId_fkey" FOREIGN KEY ("cupomId") REFERENCES "Cupom"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
