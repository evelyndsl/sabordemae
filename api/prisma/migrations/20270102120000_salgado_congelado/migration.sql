-- Salgado frito ou congelado, com preço próprio para o congelado
CREATE TYPE "TipoPreparo" AS ENUM ('FRITO', 'CONGELADO');

ALTER TABLE "Pedido" ADD COLUMN "preparo" "TipoPreparo" NOT NULL DEFAULT 'FRITO';

ALTER TABLE "FaixaPreco" ADD COLUMN "valorCongelado" DECIMAL(10,2);

ALTER TABLE "Configuracao" ADD COLUMN "valorCongeladoAcimaDe100" DECIMAL(10,2);

-- Aviso de reajuste que continua depois de os preços novos passarem a valer
ALTER TABLE "Configuracao" ADD COLUMN "reajusteAplicadoEm" VARCHAR(10);
